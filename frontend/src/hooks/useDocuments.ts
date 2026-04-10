'use client';

import { useState, useCallback, useEffect } from 'react';
import { listDocuments } from '@/lib/api';
import type { Document, DocumentListResponse, ListParams } from '@/types';

export function useDocuments(initialParams: ListParams = {}) {
  const [data, setData] = useState<DocumentListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useState<ListParams>({ page: 1, page_size: 20, ...initialParams });

  const fetch = useCallback(async (p: ListParams = params) => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDocuments(p);
      setData(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => {
    fetch(params);
  }, [params]);

  const updateParams = useCallback((updates: Partial<ListParams>) => {
    setParams((prev) => ({ ...prev, ...updates, page: updates.page ?? 1 }));
  }, []);

  // Live update a single document in the list
  const updateDocument = useCallback((updated: Partial<Document> & { id: string }) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((d) =>
          d.id === updated.id ? { ...d, ...updated } : d
        ),
      };
    });
  }, []);

  return { data, loading, error, params, updateParams, refresh: () => fetch(params), updateDocument };
}
