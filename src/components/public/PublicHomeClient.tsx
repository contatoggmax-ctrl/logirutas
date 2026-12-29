'use client';

import React from 'react';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import {
  COUNTRY_OPERATIONS_ES,
  PUBLIC_COUNTRY_ORDER
} from '@/lib/constants/corporateContentEs';
import { CountryFlagSvg } from '@/components/ui/CountryFlagSvg';
import { PublicCorporateShell, usePublicCorporate } from './PublicCorporateShell';
import { PublicSearchForm } from './PublicSearchForm';

function HomeInnerContent({
  brandName,
  primaryColor
}: {
  brandName: string;
  primaryColor: string;
}) {
  const { selectedCountry, setSelectedCountry, openSection } = usePublicCorporate();
  const countryOp = COUNTRY_OPERATIONS_ES[selectedCountry] || COUNTRY_OPERATIONS_ES.AR;

  return (
    <main className="flex-1 py-7 sm:py-10">
      <div className="max-w-[1080px] mx-auto px-5 sm:px-8 space-y-6">
        {/* BLOCK 1: Architectural 12-Column Carrier Hero (Zero Image Overlap) */}
        <section className="bg-white border border-slate-200/95 rounded-md shadow-carrier overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left 7 Columns: Official Waybill Lookup */}
            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-5">
                {/* Clean SVG Jurisdiction Selector Tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    División Nacional
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PUBLIC_COUNTRY_ORDER.map((code) => {
                      const c = COUNTRY_OPERATIONS_ES[code];
                      const active = selectedCountry === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setSelectedCountry(code)}
                          className={`h-7 px-2.5 rounded text-xs inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0C1726] text-white border-[#0C1726] font-semibold'
                              : 'bg-slate-50/70 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <CountryFlagSvg code={code} className="w-3.5 h-2.5" />
                          <span>{c.nameEs}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Editorial Heading */}
                <div className="space-y-2">
                  <h1 className="text-xl sm:text-[26px] font-bold text-[#0C1726] tracking-tight leading-snug">
                    Seguimiento oficial de envíos y trazabilidad de guía
                  </h1>
                  <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                    Consulte en tiempo real los registros ópticos de admisión, tránsito troncal y distribución domiciliaria para órdenes gestionadas en{' '}
                    <strong className="font-semibold text-[#0C1726]">
                      {countryOp.nameEs}
                    </strong>
                    .
                  </p>
                </div>

                {/* Search Input */}
                <PublicSearchForm primaryColor={primaryColor} />
              </div>

              {/* Technical Metadata Footer Line */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="truncate">
                  <strong className="font-semibold text-slate-700">Nodo central:</strong>{' '}
                  {countryOp.nationalHubEs}
                </span>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {countryOp.timezoneLabelEs}
                </span>
              </div>
            </div>

            {/* Right 5 Columns: Full Unobstructed Fleet & Distribution Center Photograph */}
            <div className="lg:col-span-5 relative bg-[#0C1726] min-h-[220px] sm:min-h-[280px] lg:min-h-full border-t lg:border-t-0 lg:border-l border-slate-200">
              <img
                src="/banner-logirutas.jpg"
                alt={`${brandName} — Planta de clasificación y flota de distribución`}
                className="w-full h-full object-cover object-center block"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0C1726]/85 via-[#0C1726]/15 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5 text-white">
                <p className="text-[10px] font-mono uppercase tracking-[0.1em] text-slate-300">
                  Infraestructura Operativa · {countryOp.code}
                </p>
                <p className="text-xs font-semibold text-white mt-0.5">
                  Centro de Clasificación y Flota Homologada de Última Milla
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* BLOCK 2: Single Cohesive National Operations Datasheet (Zero Floating Mini-Boxes) */}
        <section
          aria-label={`Parámetros operativos en ${countryOp.nameEs}`}
          className="bg-white border border-slate-200/95 rounded-md shadow-carrier overflow-hidden"
        >
          <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CountryFlagSvg code={countryOp.code} className="w-[18px] h-[13px]" />
              <h2 className="text-xs sm:text-[13px] font-semibold text-[#0C1726]">
                {countryOp.officialUnitNameEs}
              </h2>
              <span className="hidden md:inline text-slate-300">|</span>
              <span className="hidden md:inline text-xs text-slate-500">
                {countryOp.territorialScopeEs}
              </span>
            </div>

            <button
              type="button"
              onClick={() => openSection('cobertura-paises')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C1726] hover:underline cursor-pointer self-start sm:self-auto"
            >
              <span>Especificación técnica completa</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80">
            {/* Cell 1: Regional Hubs */}
            <div className="p-6 space-y-2.5">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                01 · Nodos Troncales de Clasificación
              </span>
              <p className="text-xs text-slate-600 leading-relaxed">
                {countryOp.coverageSummaryEs}.
              </p>
              <ul className="space-y-1.5 pt-1">
                {countryOp.regionalNodesEs.slice(0, 3).map((node) => (
                  <li
                    key={node}
                    className="flex items-center gap-2 text-xs font-medium text-slate-800"
                  >
                    <span className="w-1 h-1 rounded-full bg-[#0C1726] shrink-0" />
                    <span className="truncate">{node}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Cell 2: Transit Windows */}
            <div className="p-6 space-y-2.5">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                02 · Ventanas Operativas de Tránsito
              </span>
              <dl className="space-y-2 text-xs">
                <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">Urbano / Metropolitano</dt>
                  <dd className="font-semibold text-[#0C1726] text-right">
                    {countryOp.slaUrbanEs.replace(/\s*\(.*\)/, '')}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">Corredores Regionales</dt>
                  <dd className="font-semibold text-[#0C1726] text-right">
                    {countryOp.slaRegionalEs.replace(/\s*\(.*\)/, '')}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-slate-500">Interior / Red Asociada</dt>
                  <dd className="font-semibold text-[#0C1726] text-right">
                    {countryOp.slaExtendedEs.replace(/\s*\(.*\)/, '')}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Cell 3: Delivery Governance & Data Privacy */}
            <div className="p-6 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2.5">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  03 · Custodia, Entregas y Privacidad
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Protocolo estandarizado de hasta tres (3) intentos de entrega en domicilio, custodia en agencia local y anonimización pública bajo{' '}
                  <span className="font-medium text-slate-800">
                    {countryOp.privacyLawEs.split('(')[0].trim()}
                  </span>
                  .
                </p>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-4 text-xs font-semibold text-[#0C1726]">
                <button
                  type="button"
                  onClick={() => openSection('protocolo-entregas')}
                  className="hover:underline cursor-pointer"
                >
                  Protocolo de reparto →
                </button>
                <button
                  type="button"
                  onClick={() => openSection('politica-privacidad')}
                  className="hover:underline cursor-pointer"
                >
                  Privacidad legal →
                </button>
              </div>
            </div>
          </div>

          {/* Slim Institutional Strip Attached Cleanly to Bottom of Datasheet */}
          <div className="px-6 py-3 bg-slate-50/70 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0C1726] shrink-0" />
              Cadena de custodia auditada desde admisión en planta hasta confirmación en domicilio.
            </span>

            <div className="flex flex-wrap items-center gap-3 font-medium text-slate-700">
              <button
                type="button"
                onClick={() => openSection('quienes-somos')}
                className="hover:text-[#0C1726] hover:underline cursor-pointer"
              >
                Quiénes Somos
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => openSection('glosario-faq')}
                className="hover:text-[#0C1726] hover:underline cursor-pointer"
              >
                Preguntas Frecuentes
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => openSection('terminos-condiciones')}
                className="hover:text-[#0C1726] hover:underline cursor-pointer"
              >
                Términos y Condiciones
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export function PublicHomeClient({
  brandName,
  primaryColor,
  logoUrl
}: {
  brandName: string;
  primaryColor: string;
  logoUrl: string | null;
}) {
  return (
    <PublicCorporateShell
      brandName={brandName}
      primaryColor={primaryColor}
      logoUrl={logoUrl}
      initialCountry="AR"
      showNewSearchLink={false}
    >
      <HomeInnerContent brandName={brandName} primaryColor={primaryColor} />
    </PublicCorporateShell>
  );
}
