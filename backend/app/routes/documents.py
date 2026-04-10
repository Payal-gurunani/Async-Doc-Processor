import os
import uuid
import json
import logging
from pathlib import Path
from typing import Optional

import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse, JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.config import settings
from app.core.redis_client import get_async_redis
from app.services.document_service import DocumentService
from app.schemas.document import (
    DocumentResponse, DocumentListResponse, DocumentUpdate,
    RetryResponse, FinalizeResponse
)
from app.workers.document_worker import process_document

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/documents", tags=["documents"])


# ─── Upload ────────────────────────────────────────────────────────────────────

@router.post("/upload", response_model=list[DocumentResponse], status_code=201)
async def upload_documents(
    files: list[UploadFile] = File(...),
    db: AsyncSession = Depends(get_db),
):
    """Upload one or multiple documents and queue async processing jobs."""
    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)

    service = DocumentService(db)
    results = []

    for file in files:
        if file.size and file.size > settings.MAX_FILE_SIZE:
            raise HTTPException(status_code=413, detail=f"File {file.filename} exceeds maximum size")

        # Save file with unique name
        file_ext = Path(file.filename).suffix
        unique_name = f"{uuid.uuid4()}{file_ext}"
        file_path = upload_dir / unique_name

        async with aiofiles.open(file_path, "wb") as f:
            content = await file.read()
            await f.write(content)

        file_size = os.path.getsize(file_path)
        file_type = file.content_type or "application/octet-stream"

        # Create DB record
        from app.schemas.document import DocumentCreate
        doc = await service.create(DocumentCreate(
            filename=unique_name,
            original_filename=file.filename,
            file_type=file_type,
            file_size=file_size,
            file_path=str(file_path),
        ))

        # Dispatch Celery task ASYNCHRONOUSLY — never blocks request
        task = process_document.apply_async(
            args=[str(doc.id), file.filename],
            queue="documents",
        )

        # Update with task ID
        await service.update_status(doc.id, "queued", celery_task_id=task.id)
        await db.commit()
        await db.refresh(doc)

        results.append(DocumentResponse.model_validate(doc))
        logger.info(f"Queued doc={doc.id} task={task.id} file={file.filename}")

    return results


# ─── List ──────────────────────────────────────────────────────────────────────

@router.get("", response_model=DocumentListResponse)
async def list_documents(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    sort_by: str = Query("created_at"),
    sort_order: str = Query("desc"),
    db: AsyncSession = Depends(get_db),
):
    service = DocumentService(db)
    return await service.list_documents(
        page=page,
        page_size=page_size,
        search=search,
        status=status,
        sort_by=sort_by,
        sort_order=sort_order,
    )


# ─── Get Single ────────────────────────────────────────────────────────────────

@router.get("/{doc_id}", response_model=DocumentResponse)
async def get_document(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    service = DocumentService(db)
    doc = await service.get_by_id(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return DocumentResponse.model_validate(doc)


# ─── Update Result ─────────────────────────────────────────────────────────────

@router.put("/{doc_id}", response_model=DocumentResponse)
async def update_document(
    doc_id: uuid.UUID,
    data: DocumentUpdate,
    db: AsyncSession = Depends(get_db),
):
    service = DocumentService(db)
    doc = await service.get_by_id(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.is_finalized:
        raise HTTPException(status_code=409, detail="Cannot update a finalized document")

    updated = await service.update_result(doc_id, data)
    await db.commit()
    return DocumentResponse.model_validate(updated)


# ─── Finalize ──────────────────────────────────────────────────────────────────

@router.post("/{doc_id}/finalize", response_model=FinalizeResponse)
async def finalize_document(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    service = DocumentService(db)
    doc = await service.get_by_id(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.status != "completed":
        raise HTTPException(status_code=409, detail="Only completed documents can be finalized")
    if doc.is_finalized:
        raise HTTPException(status_code=409, detail="Document is already finalized")

    finalized = await service.finalize(doc_id)
    await db.commit()
    return FinalizeResponse(
        doc_id=str(doc_id),
        message="Document finalized successfully",
        finalized_at=finalized.finalized_at,
    )


# ─── Retry ─────────────────────────────────────────────────────────────────────

@router.post("/{doc_id}/retry", response_model=RetryResponse)
async def retry_document(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    service = DocumentService(db)
    doc = await service.get_by_id(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.status not in ("failed", "queued"):
        raise HTTPException(status_code=409, detail="Only failed documents can be retried")
    if doc.is_finalized:
        raise HTTPException(status_code=409, detail="Cannot retry a finalized document")

    task = process_document.apply_async(
        args=[str(doc.id), doc.original_filename],
        queue="documents",
    )

    await service.mark_for_retry(doc_id, task.id)
    await db.commit()
    logger.info(f"Retrying doc={doc_id} new_task={task.id} retry_count={doc.retry_count + 1}")

    return RetryResponse(
        doc_id=str(doc_id),
        celery_task_id=task.id,
        message=f"Retry queued (attempt {doc.retry_count + 1})",
    )


# ─── Export JSON ───────────────────────────────────────────────────────────────

@router.get("/export/json")
async def export_json(db: AsyncSession = Depends(get_db)):
    service = DocumentService(db)
    docs = await service.get_all_finalized()
    data = [DocumentResponse.model_validate(d).model_dump(mode="json") for d in docs]
    return JSONResponse(
        content={"exported_at": __import__("datetime").datetime.utcnow().isoformat(), "count": len(data), "documents": data},
        headers={"Content-Disposition": "attachment; filename=documents_export.json"},
    )


@router.get("/export/csv")
async def export_csv(db: AsyncSession = Depends(get_db)):
    service = DocumentService(db)
    docs = await service.get_all_finalized()
    csv_content = service.export_to_csv(docs)

    return StreamingResponse(
        iter([csv_content]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=documents_export.csv"},
    )


# ─── WebSocket Progress ────────────────────────────────────────────────────────

@router.websocket("/ws/progress/{doc_id}")
async def websocket_progress(websocket: WebSocket, doc_id: str):
    """
    WebSocket endpoint that subscribes to Redis Pub/Sub and streams
    real-time progress events for a specific document to the client.
    """
    await websocket.accept()
    redis_client = await get_async_redis()
    pubsub = redis_client.pubsub()

    try:
        await pubsub.subscribe(settings.REDIS_PUBSUB_CHANNEL)
        logger.info(f"[WS] Client connected for doc={doc_id}")

        async for message in pubsub.listen():
            if message["type"] != "message":
                continue

            try:
                event = json.loads(message["data"])
                # Filter events for this specific document
                if event.get("doc_id") == doc_id:
                    await websocket.send_json(event)
                    # Close WS when job terminates
                    if event.get("status") in ("completed", "failed"):
                        break
            except json.JSONDecodeError:
                continue

    except WebSocketDisconnect:
        logger.info(f"[WS] Client disconnected for doc={doc_id}")
    except Exception as e:
        logger.error(f"[WS] Error for doc={doc_id}: {e}")
    finally:
        await pubsub.unsubscribe(settings.REDIS_PUBSUB_CHANNEL)
        await pubsub.close()


# ─── WebSocket All Progress ────────────────────────────────────────────────────

@router.websocket("/ws/progress")
async def websocket_all_progress(websocket: WebSocket):
    """
    WebSocket endpoint that streams ALL progress events (for dashboard view).
    """
    await websocket.accept()
    redis_client = await get_async_redis()
    pubsub = redis_client.pubsub()

    try:
        await pubsub.subscribe(settings.REDIS_PUBSUB_CHANNEL)
        logger.info("[WS] Dashboard client connected")

        async for message in pubsub.listen():
            if message["type"] != "message":
                continue
            try:
                event = json.loads(message["data"])
                await websocket.send_json(event)
            except (json.JSONDecodeError, Exception):
                continue

    except WebSocketDisconnect:
        logger.info("[WS] Dashboard client disconnected")
    except Exception as e:
        logger.error(f"[WS] Dashboard error: {e}")
    finally:
        await pubsub.unsubscribe(settings.REDIS_PUBSUB_CHANNEL)
        await pubsub.close()
