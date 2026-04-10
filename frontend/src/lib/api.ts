import axios from 'axios';
import type { Document, DocumentListResponse, ExtractedData, ListParams } from '@/types';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000',
  timeout: 30000,
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const msg = err.response?.data?.detail || err.message || 'Unknown error';
    return Promise.reject(new Error(msg));
  }
);

// ─── Documents ──────────────────────────────────────────────────────────────

export async function uploadDocuments(files: File[]): Promise<Document[]> {
  const form = new FormData();
  files.forEach((f) => form.append('files', f));
  const { data } = await api.post<Document[]>('/api/documents/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function listDocuments(params: ListParams = {}): Promise<DocumentListResponse> {
  const { data } = await api.get<DocumentListResponse>('/api/documents', { params });
  return data;
}

export async function getDocument(id: string): Promise<Document> {
  const { data } = await api.get<Document>(`/api/documents/${id}`);
  return data;
}

export async function updateDocument(id: string, result_json: ExtractedData): Promise<Document> {
  const { data } = await api.put<Document>(`/api/documents/${id}`, { result_json });
  return data;
}

export async function finalizeDocument(id: string): Promise<{ doc_id: string; message: string; finalized_at: string }> {
  const { data } = await api.post(`/api/documents/${id}/finalize`);
  return data;
}

export async function retryDocument(id: string): Promise<{ doc_id: string; celery_task_id: string; message: string }> {
  const { data } = await api.post(`/api/documents/${id}/retry`);
  return data;
}

export function getExportUrl(format: 'json' | 'csv'): string {
  return `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/api/documents/export/${format}`;
}

// ─── WebSocket ───────────────────────────────────────────────────────────────

export function createProgressWebSocket(docId?: string): WebSocket {
  const wsBase = (process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000');
  const path = docId ? `/api/documents/ws/progress/${docId}` : '/api/documents/ws/progress';
  return new WebSocket(`${wsBase}${path}`);
}
