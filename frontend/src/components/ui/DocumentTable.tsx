'use client';

import { useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Search, ArrowUpDown, ChevronLeft, ChevronRight, RefreshCw, Filter } from 'lucide-react';
import { useDocuments } from '@/hooks/useDocuments';
import { useProgressWebSocket } from '@/hooks/useProgressWebSocket';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatBytes, formatRelative, getFileIcon, STAGE_LABELS } from '@/lib/utils';
import type { DocumentStatus, ProgressEvent } from '@/types';

const STATUS_FILTERS: { value: DocumentStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'queued', label: 'Queued' },
  { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
];

export function DocumentTable() {
  const { data, loading, error, params, updateParams, refresh, updateDocument } = useDocuments();

  // Subscribe to ALL progress events for live dashboard updates
  const handleEvent = useCallback((event: ProgressEvent) => {
    updateDocument({
      id: event.doc_id,
      status: event.status,
      stage: event.stage,
      progress: event.progress,
    });
  }, [updateDocument]);

  useProgressWebSocket({ onEvent: handleEvent, enabled: true });

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateParams({ search: e.target.value, page: 1 });
  };

  const handleSort = (field: string) => {
    updateParams({
      sort_by: field,
      sort_order: params.sort_by === field && params.sort_order === 'asc' ? 'desc' : 'asc',
    });
  };

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <p className="text-red-400">{error}</p>
        <Button onClick={refresh} variant="secondary" size="sm">
          <RefreshCw className="w-3.5 h-3.5" /> Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            placeholder="Search documents..."
            value={params.search || ''}
            onChange={handleSearch}
            className="w-full pl-9 pr-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-colors"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
          <div className="flex gap-1">
            {STATUS_FILTERS.map(({ value, label }) => (
              <button
                key={value}
                onClick={() => updateParams({ status: value as DocumentStatus | '', page: 1 })}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  params.status === value
                    ? 'bg-indigo-600 text-white'
                    : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Button onClick={refresh} variant="ghost" size="sm" loading={loading}>
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="border border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-900/60">
                <th className="text-left px-4 py-3">
                  <button
                    onClick={() => handleSort('original_filename')}
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Document <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-zinc-400">Status</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-zinc-400 hidden md:table-cell">Progress</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-zinc-400 hidden lg:table-cell">Size</th>
                <th className="text-left px-4 py-3">
                  <button
                    onClick={() => handleSort('created_at')}
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Created <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="text-right px-4 py-3 text-xs font-medium text-zinc-400">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading && !data ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    {Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="px-4 py-4">
                        <div className="h-4 bg-zinc-800 rounded w-3/4" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : data?.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-16 text-zinc-500">
                    No documents found
                  </td>
                </tr>
              ) : (
                data?.items.map((doc) => (
                  <tr key={doc.id} className="hover:bg-zinc-900/40 transition-colors group">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="text-lg">{getFileIcon(doc.file_type)}</span>
                        <div className="min-w-0">
                          <p className="text-zinc-200 font-medium truncate max-w-[200px]">{doc.original_filename}</p>
                          {doc.is_finalized && (
                            <span className="text-xs text-amber-400/80 font-medium">Finalized</span>
                          )}
                          {doc.stage && doc.status === 'processing' && (
                            <p className="text-xs text-indigo-400/80">{STAGE_LABELS[doc.stage]}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={doc.status} pulse />
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <div className="w-28">
                        <ProgressBar progress={doc.progress} status={doc.status} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-zinc-500 text-xs font-mono hidden lg:table-cell">
                      {formatBytes(doc.file_size)}
                    </td>
                    <td className="px-4 py-3 text-zinc-500 text-xs">
                      {formatRelative(doc.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="text-xs text-indigo-400 hover:text-indigo-300 font-medium opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        View →
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {data && data.total_pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <p className="text-zinc-500 text-xs">
            {data.total} document{data.total !== 1 ? 's' : ''} total
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => updateParams({ page: (params.page ?? 1) - 1 })}
              disabled={(params.page ?? 1) <= 1}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-zinc-400 text-xs">
              Page {params.page} of {data.total_pages}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => updateParams({ page: (params.page ?? 1) + 1 })}
              disabled={(params.page ?? 1) >= data.total_pages}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
