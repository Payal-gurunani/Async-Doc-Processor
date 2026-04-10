from pydantic import BaseModel, Field
from typing import Optional, Any
from datetime import datetime
import uuid


class ExtractedData(BaseModel):
    title: Optional[str] = None
    category: Optional[str] = None
    summary: Optional[str] = None
    keywords: Optional[list[str]] = None
    word_count: Optional[int] = None
    language: Optional[str] = None
    sentiment: Optional[str] = None
    confidence_score: Optional[float] = None


class DocumentBase(BaseModel):
    filename: str
    original_filename: str
    file_type: str
    file_size: int


class DocumentCreate(DocumentBase):
    file_path: str
    celery_task_id: Optional[str] = None


class DocumentUpdate(BaseModel):
    result_json: Optional[dict[str, Any]] = None


class DocumentResponse(BaseModel):
    id: uuid.UUID
    filename: str
    original_filename: str
    file_type: str
    file_size: int
    status: str
    stage: Optional[str] = None
    progress: int
    celery_task_id: Optional[str] = None
    error_message: Optional[str] = None
    retry_count: int
    result_json: Optional[dict[str, Any]] = None
    is_finalized: bool
    finalized_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    completed_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class DocumentListResponse(BaseModel):
    items: list[DocumentResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class ProgressEvent(BaseModel):
    doc_id: str
    status: str
    stage: str
    progress: int
    message: str
    timestamp: float


class RetryResponse(BaseModel):
    doc_id: str
    celery_task_id: str
    message: str


class FinalizeResponse(BaseModel):
    doc_id: str
    message: str
    finalized_at: datetime


class ExportFormat(BaseModel):
    format: str = "json"
