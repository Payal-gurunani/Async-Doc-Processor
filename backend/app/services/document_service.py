import uuid
import os
import csv
import json
import math
from typing import Optional
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, or_, desc, asc

from app.models.document import Document
from app.schemas.document import DocumentCreate, DocumentUpdate, DocumentListResponse, DocumentResponse


class DocumentService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, data: DocumentCreate) -> Document:
        doc = Document(
            id=uuid.uuid4(),
            filename=data.filename,
            original_filename=data.original_filename,
            file_type=data.file_type,
            file_size=data.file_size,
            file_path=data.file_path,
            status="queued",
            progress=0,
            celery_task_id=data.celery_task_id,
        )
        self.db.add(doc)
        await self.db.commit()     # ✅ ADD THIS
        await self.db.refresh(doc)
        return doc

    async def get_by_id(self, doc_id: uuid.UUID) -> Optional[Document]:
        result = await self.db.execute(select(Document).where(Document.id == doc_id))
        return result.scalar_one_or_none()

    async def list_documents(
        self,
        page: int = 1,
        page_size: int = 20,
        search: Optional[str] = None,
        status: Optional[str] = None,
        sort_by: str = "created_at",
        sort_order: str = "desc",
    ) -> DocumentListResponse:
        query = select(Document)
        count_query = select(func.count(Document.id))

        if search:
            search_filter = or_(
                Document.filename.ilike(f"%{search}%"),
                Document.original_filename.ilike(f"%{search}%"),
            )
            query = query.where(search_filter)
            count_query = count_query.where(search_filter)

        if status:
            query = query.where(Document.status == status)
            count_query = count_query.where(Document.status == status)

        total_result = await self.db.execute(count_query)
        total = total_result.scalar()

        sort_col = getattr(Document, sort_by, Document.created_at)
        if sort_order == "desc":
            query = query.order_by(desc(sort_col))
        else:
            query = query.order_by(asc(sort_col))

        offset = (page - 1) * page_size
        query = query.offset(offset).limit(page_size)

        result = await self.db.execute(query)
        items = result.scalars().all()

        return DocumentListResponse(
            items=[DocumentResponse.model_validate(item) for item in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=math.ceil(total / page_size) if total > 0 else 0,
        )

    async def update_status(
    self,
    doc_id: uuid.UUID,
    status: str,
    stage: Optional[str] = None,
    progress: Optional[int] = None,
    error_message: Optional[str] = None,
    result_json: Optional[dict] = None,
    celery_task_id: Optional[str] = None,  
) -> Optional[Document]:
        doc = await self.get_by_id(doc_id)
        if not doc:
            return None

        doc.status = status
        if stage is not None:
            doc.stage = stage
        if progress is not None:
            doc.progress = progress
        if error_message is not None:
            doc.error_message = error_message
        if result_json is not None:
            doc.result_json = result_json
        if celery_task_id is not None:
            doc.celery_task_id = celery_task_id
        if status == "completed":
            doc.completed_at = datetime.now(timezone.utc)
            doc.progress = 100

        await self.db.flush()
        await self.db.commit()
        await self.db.refresh(doc)
        return doc

    async def update_result(self, doc_id: uuid.UUID, data: DocumentUpdate) -> Optional[Document]:
        doc = await self.get_by_id(doc_id)
        if not doc or doc.is_finalized:
            return None

        if data.result_json is not None:
            doc.result_json = data.result_json

        await self.db.flush()
        await self.db.refresh(doc)
        return doc

    async def finalize(self, doc_id: uuid.UUID) -> Optional[Document]:
        doc = await self.get_by_id(doc_id)
        if not doc or doc.status != "completed" or doc.is_finalized:
            return None

        doc.is_finalized = True
        doc.finalized_at = datetime.now(timezone.utc)
        await self.db.flush()
        await self.db.refresh(doc)
        return doc

    async def mark_for_retry(self, doc_id: uuid.UUID, task_id: str) -> Optional[Document]:
        doc = await self.get_by_id(doc_id)
        if not doc or doc.is_finalized:
            return None

        doc.status = "queued"
        doc.stage = "job_queued"
        doc.progress = 0
        doc.error_message = None
        doc.celery_task_id = task_id
        doc.retry_count += 1
        await self.db.flush()
        await self.db.refresh(doc)
        return doc

    async def get_all_finalized(self) -> list[Document]:
        result = await self.db.execute(
            select(Document).where(Document.is_finalized == True).order_by(desc(Document.finalized_at))
        )
        return result.scalars().all()

    def export_to_csv(self, documents: list[Document]) -> str:
        import io
        output = io.StringIO()
        writer = csv.writer(output)

        writer.writerow([
            "id", "filename", "file_type", "file_size", "status",
            "title", "category", "summary", "keywords",
            "is_finalized", "finalized_at", "created_at"
        ])

        for doc in documents:
            result = doc.result_json or {}
            writer.writerow([
                str(doc.id),
                doc.original_filename,
                doc.file_type,
                doc.file_size,
                doc.status,
                result.get("title", ""),
                result.get("category", ""),
                result.get("summary", ""),
                ", ".join(result.get("keywords", [])),
                doc.is_finalized,
                doc.finalized_at.isoformat() if doc.finalized_at else "",
                doc.created_at.isoformat(),
            ])

        return output.getvalue()
