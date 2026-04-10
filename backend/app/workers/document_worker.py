import time
import json
import uuid
import random
import logging
from datetime import datetime, timezone

from celery import Task
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.workers.celery_app import celery_app
from app.core.config import settings
from app.core.redis_client import get_sync_redis

logger = logging.getLogger(__name__)

# Sync DB engine for Celery workers
sync_engine = create_engine(settings.SYNC_DATABASE_URL, pool_pre_ping=True)
SyncSession = sessionmaker(bind=sync_engine)

CATEGORIES = ["Legal", "Financial", "Technical", "Medical", "HR", "Marketing", "Research", "Compliance"]
SENTIMENTS = ["positive", "neutral", "negative", "mixed"]

SAMPLE_TITLES = [
    "Annual Performance Review Q4",
    "Product Roadmap 2025",
    "Vendor Agreement — Clause 12B",
    "Clinical Trial Summary Report",
    "Employee Handbook Update v3.2",
    "Market Analysis: APAC Region",
    "Security Audit Findings",
    "Budget Forecast FY2025",
    "Project Kickoff Meeting Notes",
    "Compliance Assessment Report",
]

SAMPLE_KEYWORDS_POOL = [
    "compliance", "revenue", "strategy", "performance", "audit",
    "budget", "forecast", "risk", "innovation", "governance",
    "operations", "stakeholders", "timeline", "milestones", "deliverables",
    "KPIs", "objectives", "metrics", "analysis", "reporting",
]


def publish_progress(doc_id: str, status: str, stage: str, progress: int, message: str):
    """Publish a progress event to Redis Pub/Sub channel."""
    redis_client = get_sync_redis()
    event = {
        "doc_id": doc_id,
        "status": status,
        "stage": stage,
        "progress": progress,
        "message": message,
        "timestamp": time.time(),
    }
    payload = json.dumps(event)
    redis_client.publish(settings.REDIS_PUBSUB_CHANNEL, payload)
    logger.info(f"[PubSub] Published → doc={doc_id} stage={stage} progress={progress}%")


def update_doc_in_db(doc_id: str, **kwargs):
    """Synchronous DB update for worker context."""
    from app.models.document import Document
    with SyncSession() as session:
        doc = session.query(Document).filter(Document.id == doc_id).first()
        if doc:
            for key, val in kwargs.items():
                setattr(doc, key, val)
            session.commit()


def generate_mock_extraction(filename: str) -> dict:
    """Generate realistic mock extracted data."""
    title = random.choice(SAMPLE_TITLES)
    category = random.choice(CATEGORIES)
    keywords = random.sample(SAMPLE_KEYWORDS_POOL, k=random.randint(4, 8))
    word_count = random.randint(500, 15000)

    summary = (
        f"This document covers {category.lower()} topics related to {keywords[0]} and {keywords[1]}. "
        f"The content spans approximately {word_count:,} words and addresses key aspects of {keywords[2]} "
        f"including {keywords[3]} and {keywords[4] if len(keywords) > 4 else keywords[0]}. "
        f"Main findings indicate strong correlation between {keywords[1]} and organizational {keywords[2]}."
    )

    return {
        "title": title,
        "category": category,
        "summary": summary,
        "keywords": keywords,
        "word_count": word_count,
        "language": "English",
        "sentiment": random.choice(SENTIMENTS),
        "confidence_score": round(random.uniform(0.75, 0.99), 3),
        "extracted_at": datetime.now(timezone.utc).isoformat(),
        "filename": filename,
    }


class DocumentProcessingTask(Task):
    abstract = True

    def on_failure(self, exc, task_id, args, kwargs, einfo):
        doc_id = args[0] if args else None
        if doc_id:
            error_msg = str(exc)
            update_doc_in_db(
                doc_id,
                status="failed",
                stage="job_failed",
                progress=0,
                error_message=error_msg,
            )
            publish_progress(doc_id, "failed", "job_failed", 0, f"Processing failed: {error_msg}")
        logger.error(f"Task {task_id} failed: {exc}")


@celery_app.task(
    bind=True,
    base=DocumentProcessingTask,
    name="app.workers.document_worker.process_document",
    max_retries=3,
    default_retry_delay=30,
    soft_time_limit=300,
    time_limit=360,
)
def process_document(self, doc_id: str, filename: str):
    """
    Main async document processing task.
    Executes through multiple stages with Redis Pub/Sub progress events.
    """
    logger.info(f"[Worker] Starting processing for doc={doc_id} file={filename}")

    try:
        # ─── STAGE 1: job_queued ────────────────────────────────────────────
        publish_progress(doc_id, "processing", "job_queued", 0, "Job received and queued")
        update_doc_in_db(doc_id, status="processing", stage="job_queued", progress=0)
        time.sleep(0.8)

        # ─── STAGE 2: job_started ───────────────────────────────────────────
        publish_progress(doc_id, "processing", "job_started", 5, "Worker picked up the job")
        update_doc_in_db(doc_id, status="processing", stage="job_started", progress=5)
        time.sleep(1.2)

        # ─── STAGE 3: parsing_started ───────────────────────────────────────
        publish_progress(doc_id, "processing", "parsing_started", 15, "Parsing document structure...")
        update_doc_in_db(doc_id, status="processing", stage="parsing_started", progress=15)
        time.sleep(random.uniform(1.5, 2.5))

        # Simulate parsing progress
        for pct in [25, 35]:
            publish_progress(doc_id, "processing", "parsing_started", pct, f"Parsing... {pct}% complete")
            update_doc_in_db(doc_id, stage="parsing_started", progress=pct)
            time.sleep(0.8)

        # ─── STAGE 4: parsing_completed ─────────────────────────────────────
        publish_progress(doc_id, "processing", "parsing_completed", 40, "Document structure parsed successfully")
        update_doc_in_db(doc_id, status="processing", stage="parsing_completed", progress=40)
        time.sleep(0.5)

        # ─── STAGE 5: extraction_started ────────────────────────────────────
        publish_progress(doc_id, "processing", "extraction_started", 45, "Extracting content and metadata...")
        update_doc_in_db(doc_id, status="processing", stage="extraction_started", progress=45)
        time.sleep(random.uniform(2.0, 3.5))

        # Simulate extraction progress
        for pct in [55, 65, 75, 85]:
            publish_progress(doc_id, "processing", "extraction_started", pct, f"Extracting entities... {pct}%")
            update_doc_in_db(doc_id, stage="extraction_started", progress=pct)
            time.sleep(random.uniform(0.6, 1.0))

        # ─── STAGE 6: extraction_completed ──────────────────────────────────
        extracted_data = generate_mock_extraction(filename)
        publish_progress(doc_id, "processing", "extraction_completed", 90, "Content extraction complete")
        update_doc_in_db(
            doc_id,
            status="processing",
            stage="extraction_completed",
            progress=90,
            result_json=extracted_data,
        )
        time.sleep(0.8)

        # ─── STAGE 7: job_completed ──────────────────────────────────────────
        from datetime import datetime, timezone
        update_doc_in_db(
            doc_id,
            status="completed",
            stage="job_completed",
            progress=100,
            completed_at=datetime.now(timezone.utc),
        )
        publish_progress(doc_id, "completed", "job_completed", 100, "✓ Document processed successfully")
        logger.info(f"[Worker] Completed doc={doc_id}")

        return {"status": "completed", "doc_id": doc_id, "extracted": extracted_data}

    except Exception as exc:
        logger.error(f"[Worker] Error processing doc={doc_id}: {exc}")
        # Check if we should retry
        if self.request.retries < self.max_retries:
            publish_progress(
                doc_id, "processing", "retrying",
                0, f"Error encountered, retrying ({self.request.retries + 1}/{self.max_retries})..."
            )
            raise self.retry(exc=exc, countdown=10 * (self.request.retries + 1))
        else:
            raise
