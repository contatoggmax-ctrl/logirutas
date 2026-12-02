import React from 'react';
import { STATUS_METADATA } from '@/lib/constants/statuses';
import { ShipmentStatus } from '@/lib/types';

const COLOR_STYLES = {
  blue: 'bg-slate-100 text-slate-800 border-slate-200/90',
  indigo: 'bg-slate-100 text-slate-800 border-slate-200/90',
  amber: 'bg-amber-50 text-amber-900 border-amber-200',
  orange: 'bg-blue-50 text-blue-800 border-blue-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rose: 'bg-rose-50 text-rose-800 border-rose-200'
};

const DOT_STYLES = {
  blue: 'bg-slate-600',
  indigo: 'bg-slate-700',
  amber: 'bg-amber-500',
  orange: 'bg-blue-600',
  emerald: 'bg-emerald-600',
  rose: 'bg-rose-600'
};

export function StatusBadge({
  status,
  lang = 'pt',
  size = 'sm'
}: {
  status: ShipmentStatus;
  lang?: 'pt' | 'es';
  size?: 'sm' | 'md';
}) {
  const meta = STATUS_METADATA[status] || STATUS_METADATA.PREPARING;
  const text = lang === 'es' ? meta.badgeEs : meta.shortPt;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap ${
        COLOR_STYLES[meta.color]
      } ${size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]'}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_STYLES[meta.color]}`} />
      {text}
    </span>
  );
}
