'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ArrowRight } from 'lucide-react';
import { CountryCode } from '@/lib/types';
import { COUNTRY_OPERATIONS_ES } from '@/lib/constants/corporateContentEs';
import { usePublicCorporate } from './PublicCorporateShell';

export function PublicSearchForm({
  initialCode = '',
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
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={`Ingrese N.º de guía (ej. ${exampleCode})`}
            aria-label="Número de guía"
            className="w-full h-12 rounded border border-slate-300 bg-white pl-10 pr-4 text-[#0C1726] placeholder:text-slate-400 placeholder:font-sans placeholder:tracking-normal font-mono text-sm font-semibold tracking-wider focus:outline-none focus:border-[#0C1726] focus:ring-1 focus:ring-[#0C1726] uppercase transition-colors"
            required
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="h-12 inline-flex items-center justify-center gap-2 rounded bg-[#0C1726] hover:bg-[#16263d] px-6 text-xs sm:text-sm font-semibold text-white disabled:opacity-70 transition-colors whitespace-nowrap cursor-pointer"
        >
          <span>{loading ? 'Consultando...' : 'Consultar guía'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </form>
  );
}
