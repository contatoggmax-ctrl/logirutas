import React from 'react';
import { STATUS_METADATA } from '@/lib/constants/statuses';
import { ShipmentStatus } from '@/lib/types';

const COLOR_STYLES = {
  blue: 'bg-slate-100 text-[#0C1726] border-slate-300/80',
  indigo: 'bg-slate-100 text-[#0C1726] border-slate-300/80',
  amber: 'bg-amber-50 text-amber-950 border-amber-300/90',
  orange: 'bg-sky-50 text-sky-950 border-sky-300/90',
  emerald: 'bg-emerald-50 text-emerald-900 border-emerald-300/90',
  rose: 'bg-rose-50 text-rose-900 border-rose-300/90'
};

const DOT_STYLES = {
  blue: 'bg-[#0C1726]',
  indigo: 'bg-[#0C1726]',
  amber: 'bg-amber-600',
  orange: 'bg-sky-700',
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
      className={`inline-flex items-center gap-1.5 rounded border font-semibold tracking-tight whitespace-nowrap ${
        COLOR_STYLES[meta.color]
      } ${size === 'md' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-[11px]'}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_STYLES[meta.color]}`}
      />
      {text}
    </span>
  );
}
