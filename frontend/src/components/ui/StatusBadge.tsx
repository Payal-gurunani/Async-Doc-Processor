import { cn, STATUS_CONFIG } from '@/lib/utils';
import type { DocumentStatus } from '@/types';

interface StatusBadgeProps {
  status: DocumentStatus;
  pulse?: boolean;
  className?: string;
}

export function StatusBadge({ status, pulse = false, className }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.queued;
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium', cfg.bg, cfg.color, className)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', cfg.dot, pulse && status === 'processing' && 'animate-pulse')} />
      {cfg.label}
    </span>
  );
}
