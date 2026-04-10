'use client';

import { useEffect, useState } from 'react';
import { useProgressWebSocket } from '@/hooks/useProgressWebSocket';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { STAGE_LABELS } from '@/lib/utils';
import type { Document, ProgressEvent } from '@/types';
import { CheckCircle2, XCircle, Loader2, Wifi, WifiOff } from 'lucide-react';

interface LiveProgressTrackerProps {
  document: Document;
  onUpdate?: (event: ProgressEvent) => void;
}

export function LiveProgressTracker({ document, onUpdate }: LiveProgressTrackerProps) {
  const [localProgress, setLocalProgress] = useState(document.progress);
  const [localStage, setLocalStage] = useState(document.stage);
  const [localStatus, setLocalStatus] = useState(document.status);
  const [recentMessage, setRecentMessage] = useState<string>('');
  const [events, setEvents] = useState<ProgressEvent[]>([]);

  const shouldConnect = document.status === 'queued' || document.status === 'processing';

  const { connected } = useProgressWebSocket({
    docId: document.id,
    enabled: shouldConnect,
    onEvent: (event) => {
      setLocalProgress(event.progress);
      setLocalStage(event.stage as Document['stage']);
      setLocalStatus(event.status);
      setRecentMessage(event.message);
      setEvents((prev) => [event, ...prev].slice(0, 10));
      onUpdate?.(event);
    },
  });

  useEffect(() => {
    setLocalProgress(document.progress);
    setLocalStage(document.stage);
    setLocalStatus(document.status);
  }, [document.progress, document.stage, document.status]);

  return (
    <div className="space-y-4">
      {/* Connection indicator */}
      {shouldConnect && (
        <div className="flex items-center gap-2 text-xs">
          {connected ? (
            <>
              <Wifi className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-400">Live updates active</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3 h-3 text-zinc-500" />
              <span className="text-zinc-500">Connecting to live updates...</span>
            </>
          )}
        </div>
      )}

      {/* Progress bar */}
      <ProgressBar progress={localProgress} status={localStatus} />

      {/* Current stage */}
      <div className="flex items-center gap-2 text-sm">
        {localStatus === 'processing' && (
          <Loader2 className="w-4 h-4 text-indigo-400 animate-spin flex-shrink-0" />
        )}
        {localStatus === 'completed' && (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
        )}
        {localStatus === 'failed' && (
          <XCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
        )}
        <span className="text-zinc-300 font-medium">
          {localStage ? STAGE_LABELS[localStage] : (localStatus === 'queued' ? 'Waiting in queue...' : '')}
        </span>
      </div>

      {/* Recent message */}
      {recentMessage && (
        <p className="text-xs text-zinc-500 font-mono">{recentMessage}</p>
      )}

      {/* Stage event log */}
      {events.length > 0 && (
        <div className="border border-zinc-800 rounded-lg overflow-hidden">
          <div className="px-3 py-2 bg-zinc-900 border-b border-zinc-800">
            <p className="text-xs font-medium text-zinc-400">Event Log</p>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-zinc-800/50">
            {events.map((ev, i) => (
              <div key={i} className="flex items-center justify-between px-3 py-2 text-xs">
                <span className="text-zinc-400">{ev.message}</span>
                <span className="font-mono text-zinc-600 ml-4 flex-shrink-0">{ev.progress}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
