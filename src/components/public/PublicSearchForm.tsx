'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ArrowRight } from 'lucide-react';
import { CountryCode } from '@/lib/types';
import { COUNTRY_OPERATIONS_ES } from '@/lib/constants/corporateContentEs';
import { usePublicCorporate } from './PublicCorporateShell';

export function PublicSearchForm({
  initialCode = '',
  primaryColor = '#0f172a',
  countryOverride
}: {
  initialCode?: string;
  primaryColor?: string;
  compact?: boolean;
  countryOverride?: CountryCode;
}) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { selectedCountry } = usePublicCorporate();

  const activeCountry = countryOverride || selectedCountry || 'AR';
  const exampleCode =
    COUNTRY_OPERATIONS_ES[activeCountry]?.guideFormatExample || 'ARDJJD3132';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleaned) return;
    setLoading(true);
    router.push(`/track/${encodeURIComponent(cleaned)}`);
  };

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={`N.º de guía (ej. ${exampleCode})`}
            aria-label="Número de guía"
            className="w-full h-11 rounded-md border border-slate-300 bg-white pl-10 pr-3.5 text-slate-900 placeholder:text-slate-400 font-mono text-sm font-medium tracking-wider focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 uppercase transition-colors"
            required
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          style={{ backgroundColor: primaryColor || '#0f172a' }}
          className="h-11 inline-flex items-center justify-center gap-2 rounded-md px-5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-75 transition-opacity whitespace-nowrap cursor-pointer"
        >
          <span>{loading ? 'Consultando...' : 'Consultar envío'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </form>
  );
}
