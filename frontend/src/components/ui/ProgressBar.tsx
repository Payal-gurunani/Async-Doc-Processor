'use client';

import { cn } from '@/lib/utils';
import type { DocumentStatus } from '@/types';

interface ProgressBarProps {
  progress: number;
  status: DocumentStatus;
  showLabel?: boolean;
  className?: string;
}

const barColor: Record<DocumentStatus, string> = {
  queued: 'bg-amber-400',
  processing: 'bg-indigo-500',
  completed: 'bg-emerald-500',
  failed: 'bg-red-500',
};

export function ProgressBar({ progress, status, showLabel = true, className }: ProgressBarProps) {
  const color = barColor[status] ?? barColor.queued;
  const clamped = Math.min(100, Math.max(0, progress));

  return (
    <div className={cn('space-y-1', className)}>
      {showLabel && (
        <div className="flex justify-between text-xs text-zinc-500">
          <span>Progress</span>
          <span className="font-mono">{clamped}%</span>
        </div>
      )}
      <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
        <div
          className={cn('h-full rounded-full transition-all duration-500 ease-out', color)}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
