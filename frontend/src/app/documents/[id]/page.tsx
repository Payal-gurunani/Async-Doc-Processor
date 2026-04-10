'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, RefreshCw, Save, Lock, RotateCcw,
  FileText, Tag, AlignLeft, Hash, Globe, Smile, Star,
  CheckCircle2, XCircle, Clock, Loader2, AlertTriangle
} from 'lucide-react';
import { getDocument, updateDocument, finalizeDocument, retryDocument } from '@/lib/api';
import { LiveProgressTracker } from '@/components/ui/LiveProgressTracker';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatBytes, formatDate, getFileIcon } from '@/lib/utils';
import type { Document, ExtractedData, ProgressEvent } from '@/types';
import toast from 'react-hot-toast';

// ─── Editable extracted data form ────────────────────────────────────────────

function ExtractionForm({
  data,
  onChange,
  disabled,
}: {
  data: ExtractedData;
  onChange: (d: ExtractedData) => void;
  disabled: boolean;
}) {
  const fields: { key: keyof ExtractedData; label: string; icon: React.ElementType; multiline?: boolean }[] = [
    { key: 'title', label: 'Title', icon: FileText },
    { key: 'category', label: 'Category', icon: Tag },
    { key: 'language', label: 'Language', icon: Globe },
    { key: 'sentiment', label: 'Sentiment', icon: Smile },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {fields.map(({ key, label, icon: Icon }) => (
          <div key={key} className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
              <Icon className="w-3.5 h-3.5" /> {label}
            </label>
            <input
              value={(data[key] as string) || ''}
              onChange={(e) => onChange({ ...data, [key]: e.target.value })}
              disabled={disabled}
              className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            />
          </div>
        ))}
      </div>

      {/* Summary */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
          <AlignLeft className="w-3.5 h-3.5" /> Summary
        </label>
        <textarea
          value={data.summary || ''}
          onChange={(e) => onChange({ ...data, summary: e.target.value })}
          disabled={disabled}
          rows={4}
          className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed resize-none"
        />
      </div>

      {/* Keywords */}
      <div className="space-y-2">
        <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
          <Hash className="w-3.5 h-3.5" /> Keywords
        </label>
        <input
          value={(data.keywords || []).join(', ')}
          onChange={(e) =>
            onChange({
              ...data,
              keywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean),
            })
          }
          disabled={disabled}
          placeholder="keyword1, keyword2, keyword3..."
          className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        />
        {data.keywords && data.keywords.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {data.keywords.map((kw) => (
              <span key={kw} className="tag">{kw}</span>
            ))}
          </div>
        )}
      </div>

      {/* Read-only metadata */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-800">
        {[
          { label: 'Word Count', value: data.word_count?.toLocaleString() },
          { label: 'Confidence', value: data.confidence_score ? `${(data.confidence_score * 100).toFixed(1)}%` : undefined },
          { label: 'Extracted At', value: data.extracted_at ? formatDate(data.extracted_at) : undefined },
        ].filter((f) => f.value).map(({ label, value }) => (
          <div key={label} className="space-y-1">
            <p className="text-xs text-zinc-600">{label}</p>
            <p className="text-xs text-zinc-300 font-mono">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [doc, setDoc] = useState<Document | null>(null);
  const [editedData, setEditedData] = useState<ExtractedData>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const fetchDoc = useCallback(async () => {
    try {
      const d = await getDocument(id);
      setDoc(d);
      setEditedData(d.result_json || {});
    } catch {
      toast.error('Document not found');
      router.push('/dashboard');
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    fetchDoc();
  }, [fetchDoc]);

  // Live update from WebSocket events
  const handleProgressEvent = useCallback((event: ProgressEvent) => {
    setDoc((prev) => {
      if (!prev) return prev;
      return { ...prev, status: event.status, stage: event.stage, progress: event.progress };
    });
    // If job just completed, refetch to get result_json
    if (event.status === 'completed') {
      setTimeout(fetchDoc, 500);
    }
  }, [fetchDoc]);

  const handleDataChange = (data: ExtractedData) => {
    setEditedData(data);
    setIsDirty(true);
  };

  const handleSave = async () => {
    if (!doc) return;
    setSaving(true);
    try {
      const updated = await updateDocument(doc.id, editedData);
      setDoc(updated);
      setEditedData(updated.result_json || {});
      setIsDirty(false);
      toast.success('Changes saved');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async () => {
    if (!doc) return;
    setFinalizing(true);
    try {
      await finalizeDocument(doc.id);
      await fetchDoc();
      toast.success('Document finalized — now immutable');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Finalize failed');
    } finally {
      setFinalizing(false);
    }
  };

  const handleRetry = async () => {
    if (!doc) return;
    setRetrying(true);
    try {
      const res = await retryDocument(doc.id);
      await fetchDoc();
      toast.success(res.message);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Retry failed');
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
      </div>
    );
  }

  if (!doc) return null;

  const isEditable = doc.status === 'completed' && !doc.is_finalized;
  const canFinalize = doc.status === 'completed' && !doc.is_finalized;
  const canRetry = doc.status === 'failed';

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Back + header */}
      <div className="space-y-4">
        <Link href="/dashboard" className="flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-300 transition-colors w-fit">
          <ArrowLeft className="w-4 h-4" /> Dashboard
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center text-2xl flex-shrink-0">
              {getFileIcon(doc.file_type)}
            </div>
            <div>
              <h1 className="text-xl font-bold text-zinc-100 break-all">{doc.original_filename}</h1>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <StatusBadge status={doc.status} pulse />
                {doc.is_finalized && (
                  <span className="flex items-center gap-1 px-2.5 py-1 bg-amber-400/10 rounded-full text-xs text-amber-400 font-medium">
                    <Lock className="w-3 h-3" /> Finalized
                  </span>
                )}
                <span className="text-xs text-zinc-600 font-mono">{formatBytes(doc.file_size)}</span>
                <span className="text-xs text-zinc-600">{formatDate(doc.created_at)}</span>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2 flex-shrink-0">
            <Button variant="ghost" size="sm" onClick={fetchDoc}>
              <RefreshCw className="w-3.5 h-3.5" />
            </Button>
            {canRetry && (
              <Button variant="secondary" size="sm" onClick={handleRetry} loading={retrying}>
                <RotateCcw className="w-3.5 h-3.5" /> Retry
              </Button>
            )}
            {isEditable && isDirty && (
              <Button variant="secondary" size="sm" onClick={handleSave} loading={saving}>
                <Save className="w-3.5 h-3.5" /> Save
              </Button>
            )}
            {canFinalize && (
              <Button variant="success" size="sm" onClick={handleFinalize} loading={finalizing}>
                <Lock className="w-3.5 h-3.5" /> Finalize
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Processing status */}
        <div className="lg:col-span-1 space-y-4">
          <div className="card space-y-4">
            <h2 className="section-title text-base">Processing Status</h2>
            <LiveProgressTracker document={doc} onUpdate={handleProgressEvent} />
          </div>

          {/* Metadata */}
          <div className="card space-y-3">
            <h2 className="section-title text-base">File Info</h2>
            {[
              { label: 'Task ID', value: doc.celery_task_id?.slice(0, 16) + '...' },
              { label: 'Retries', value: String(doc.retry_count) },
              { label: 'File Type', value: doc.file_type },
              { label: 'Size', value: formatBytes(doc.file_size) },
              ...(doc.completed_at ? [{ label: 'Completed', value: formatDate(doc.completed_at) }] : []),
              ...(doc.finalized_at ? [{ label: 'Finalized', value: formatDate(doc.finalized_at) }] : []),
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between items-start text-sm">
                <span className="text-zinc-500 text-xs">{label}</span>
                <span className="text-zinc-300 font-mono text-xs text-right max-w-[60%] break-all">{value}</span>
              </div>
            ))}
          </div>

          {/* Error */}
          {doc.error_message && (
            <div className="card border-red-500/20 bg-red-500/5 space-y-2">
              <div className="flex items-center gap-2 text-red-400 text-sm font-medium">
                <AlertTriangle className="w-4 h-4" /> Error
              </div>
              <p className="text-xs text-red-300/80 font-mono leading-relaxed">{doc.error_message}</p>
            </div>
          )}
        </div>

        {/* Right: Extracted data */}
        <div className="lg:col-span-2">
          <div className="card space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="section-title text-base">Extracted Data</h2>
              {doc.is_finalized && (
                <div className="flex items-center gap-1.5 text-xs text-amber-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Read-only after finalization</span>
                </div>
              )}
            </div>

            {doc.status !== 'completed' && doc.status !== 'failed' ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
                <div className="w-12 h-12 rounded-full bg-indigo-500/10 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
                </div>
                <p className="text-zinc-400 text-sm">Waiting for extraction to complete...</p>
                <p className="text-zinc-600 text-xs">Extracted data will appear here automatically</p>
              </div>
            ) : doc.status === 'failed' ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
                <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center">
                  <XCircle className="w-6 h-6 text-red-400" />
                </div>
                <p className="text-zinc-400 text-sm">Processing failed</p>
                <p className="text-zinc-600 text-xs">Use Retry to reprocess this document</p>
              </div>
            ) : (
              <ExtractionForm
                data={editedData}
                onChange={handleDataChange}
                disabled={!isEditable}
              />
            )}

            {/* Save bar */}
            {isEditable && (
              <div className="flex items-center justify-between pt-4 border-t border-zinc-800">
                <p className="text-xs text-zinc-500">
                  {isDirty ? '● Unsaved changes' : '✓ All changes saved'}
                </p>
                <div className="flex gap-2">
                  {isDirty && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => { setEditedData(doc.result_json || {}); setIsDirty(false); }}
                    >
                      Discard
                    </Button>
                  )}
                  <Button variant="primary" size="sm" onClick={handleSave} loading={saving} disabled={!isDirty}>
                    <Save className="w-3.5 h-3.5" /> Save Changes
                  </Button>
                </div>
              </div>
            )}

            {canFinalize && !isDirty && (
              <div className="pt-4 border-t border-zinc-800">
                <div className="flex items-center justify-between p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-xl">
                  <div>
                    <p className="text-sm font-medium text-emerald-400">Ready to finalize?</p>
                    <p className="text-xs text-zinc-500 mt-0.5">Finalizing locks this document permanently.</p>
                  </div>
                  <Button variant="success" size="sm" onClick={handleFinalize} loading={finalizing}>
                    <Lock className="w-3.5 h-3.5" /> Finalize
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
