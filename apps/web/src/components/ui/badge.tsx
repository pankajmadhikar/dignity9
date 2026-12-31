import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const badgeStyles: Record<string, string> = {
  WAITING: 'bg-amber-100 text-amber-950',
  REGISTERED: 'bg-stone-200 text-stone-800',
  CALLED: 'bg-sky-100 text-sky-950',
  IN_CONSULTATION: 'bg-indigo-100 text-indigo-950',
  COMPLETED: 'bg-stone-100 text-stone-600',
  CANCELLED: 'bg-stone-100 text-stone-500',
  NO_SHOW: 'bg-rose-100 text-rose-900',
  EMERGENCY: 'bg-rose-700 text-white',
  HIGH: 'bg-rose-100 text-rose-900',
  MEDIUM: 'bg-amber-100 text-amber-950',
  APPROVED: 'bg-emerald-100 text-emerald-950',
  DRAFT: 'bg-stone-200 text-stone-700',
  REPORT_AVAILABLE: 'bg-sky-100 text-sky-950',
  REVIEWED: 'bg-emerald-100 text-emerald-950',
  ORDERED: 'bg-stone-200 text-stone-700',
  SENT: 'bg-emerald-100 text-emerald-950',
  FAILED: 'bg-rose-100 text-rose-900',
  SKIPPED: 'bg-stone-200 text-stone-700',
  QUEUED: 'bg-amber-100 text-amber-950',
};

export function Badge({ value, children, className }: { value: string; children?: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-semibold', badgeStyles[value] ?? 'bg-stone-200 text-stone-700', className)}>
      {children ?? value[0]?.toUpperCase() + value.slice(1).toLowerCase().replaceAll('_', ' ')}
    </span>
  );
}
