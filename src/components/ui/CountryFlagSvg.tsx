import React from 'react';
import { CountryCode } from '@/lib/types';

export function CountryFlagSvg({
  code,
  className = 'w-[18px] h-[13px]'
}: {
  code: CountryCode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden rounded-[2px] ring-1 ring-slate-900/15 shrink-0 ${className}`}
      aria-hidden="true"
    >
      {code === 'AR' && (
        <svg viewBox="0 0 24 16" className="w-full h-full block">
          <rect width="24" height="16" fill="#74ACDF" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="1.65" fill="#F6B40E" />
        </svg>
      )}
      {code === 'CL' && (
        <svg viewBox="0 0 24 16" className="w-full h-full block">
          <rect width="24" height="8" fill="#FFFFFF" />
          <rect y="8" width="24" height="8" fill="#D52B1E" />
          <rect width="8.5" height="8" fill="#0039A6" />
          <polygon
            points="4.25,1.8 4.85,3.55 6.7,3.55 5.2,4.65 5.75,6.4 4.25,5.3 2.75,6.4 3.3,4.65 1.8,3.55 3.65,3.55"
            fill="#FFFFFF"
          />
        </svg>
      )}
      {code === 'CO' && (
        <svg viewBox="0 0 24 16" className="w-full h-full block">
          <rect width="24" height="8" fill="#FCD116" />
          <rect y="8" width="24" height="4" fill="#003893" />
          <rect y="12" width="24" height="4" fill="#CE1126" />
        </svg>
      )}
      {code === 'MX' && (
        <svg viewBox="0 0 24 16" className="w-full h-full block">
          <rect width="8" height="16" fill="#006847" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#CE1126" />
          <circle cx="12" cy="8" r="1.55" fill="#8C6239" />
        </svg>
      )}
    </span>
  );
}

/**
 * Deterministic postal manifest barcode SVG generated from the shipment tracking code.
 * Gives tracking manifests the exact visual authority of DHL / FedEx / Andreani waybills.
 */
export function GuideBarcodeSvg({
  code,
  className = 'h-8 w-36'
}: {
  code: string;
  className?: string;
}) {
  const clean = (code || 'LOGIRUTAS').toUpperCase();
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 0;

  // Start guard bars
  bars.push({ x: cursor, w: 1.6 });
  cursor += 2.8;
  bars.push({ x: cursor, w: 1.0 });
  cursor += 2.4;

  for (let i = 0; i < clean.length; i++) {
    const charVal = clean.charCodeAt(i);
    const w1 = (charVal % 3) + 1;
    const g1 = ((charVal >> 1) % 2) + 1.2;
    const w2 = ((charVal >> 2) % 3) + 1;
    const g2 = ((charVal >> 3) % 2) + 1.4;

    bars.push({ x: cursor, w: w1 * 0.85 });
    cursor += w1 * 0.85 + g1;
    bars.push({ x: cursor, w: w2 * 0.85 });
    cursor += w2 * 0.85 + g2;
  }

  // Stop guard bars
  bars.push({ x: cursor, w: 1.2 });
  cursor += 2.4;
  bars.push({ x: cursor, w: 1.8 });
  cursor += 1.8;

  return (
    <svg
      viewBox={`0 0 ${cursor.toFixed(1)} 28`}
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
    >
      {bars.map((b, idx) => (
        <rect
          key={idx}
          x={b.x.toFixed(2)}
          y="0"
          width={b.w.toFixed(2)}
          height="28"
          fill="#0C1726"
        />
      ))}
    </svg>
  );
}
