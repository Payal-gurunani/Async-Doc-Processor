export type DocumentStatus = 'queued' | 'processing' | 'completed' | 'failed';

export type DocumentStage =
  | 'job_queued'
  | 'job_started'
  | 'parsing_started'
  | 'parsing_completed'
  | 'extraction_started'
  | 'extraction_completed'
  | 'job_completed'
  | 'job_failed'
  | 'retrying';

export interface ExtractedData {
  title?: string;
  category?: string;
  summary?: string;
  keywords?: string[];
  word_count?: number;
  language?: string;
  sentiment?: string;
  confidence_score?: number;
  extracted_at?: string;
  filename?: string;
}

export interface Document {
  id: string;
  filename: string;
  original_filename: string;
  file_type: string;
  file_size: number;
  status: DocumentStatus;
  stage?: DocumentStage;
  progress: number;
  celery_task_id?: string;
  error_message?: string;
  retry_count: number;
  result_json?: ExtractedData;
  is_finalized: boolean;
  finalized_at?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}

export interface DocumentListResponse {
  items: Document[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ProgressEvent {
  doc_id: string;
  status: DocumentStatus;
  stage: DocumentStage;
  progress: number;
  message: string;
  timestamp: number;
}

export interface ListParams {
  page?: number;
  page_size?: number;
  search?: string;
  status?: DocumentStatus | '';
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
}
