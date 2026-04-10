'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { createProgressWebSocket } from '@/lib/api';
import type { ProgressEvent } from '@/types';

interface UseProgressWebSocketOptions {
  docId?: string;
  onEvent?: (event: ProgressEvent) => void;
  enabled?: boolean;
}

export function useProgressWebSocket({ docId, onEvent, enabled = true }: UseProgressWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<ProgressEvent | null>(null);

  const connect = useCallback(() => {
    if (!enabled) return;

    try {
      const ws = createProgressWebSocket(docId);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
      };

      ws.onmessage = (e) => {
        try {
          const event: ProgressEvent = JSON.parse(e.data);
          setLastEvent(event);
          onEvent?.(event);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = (e) => {
        setConnected(false);
        // Reconnect unless intentionally closed or job finished
        if (e.code !== 1000) {
          reconnectTimer.current = setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      reconnectTimer.current = setTimeout(connect, 5000);
    }
  }, [docId, enabled, onEvent]);

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        wsRef.current.close(1000);
        wsRef.current = null;
      }
    };
  }, [connect]);

  return { connected, lastEvent };
}
