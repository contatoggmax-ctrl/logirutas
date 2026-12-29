'use client';

import React from 'react';
import {
  MapPin,
  Clock,
  ShieldCheck,
  Building2,
  Truck,
  ChevronRight,
  CheckCircle2,
  Lock
} from 'lucide-react';
import {
  COUNTRY_OPERATIONS_ES,
  PUBLIC_COUNTRY_ORDER
} from '@/lib/constants/corporateContentEs';
import { PublicCorporateShell, usePublicCorporate } from './PublicCorporateShell';
import { PublicSearchForm } from './PublicSearchForm';

function HomeInnerContent({
  brandName,
  primaryColor
}: {
  brandName: string;
  primaryColor: string;
}) {
  const { selectedCountry, setSelectedCountry, openSection, openSidebar } =
    usePublicCorporate();
  const countryOp = COUNTRY_OPERATIONS_ES[selectedCountry] || COUNTRY_OPERATIONS_ES.AR;

  return (
    <>
      {/* Hero Fleet Banner */}
      <section className="w-full bg-[#0B192C] border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto relative overflow-hidden">
          <img
            src="/banner-logirutas.jpg"
            alt={`${brandName} — Flota y centro de clasificación logística`}
            className="w-full h-44 sm:h-64 md:h-72 object-cover object-top block opacity-95"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B192C]/80 via-[#0B192C]/20 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 sm:bottom-12 sm:left-6 sm:right-6 flex flex-wrap items-center justify-between gap-2 text-white">
            <div>
              <span className="inline-block text-[10px] font-semibold uppercase tracking-[0.1em] bg-white/15 backdrop-blur-xs border border-white/20 px-2.5 py-0.5 rounded">
                {countryOp.flag} {countryOp.officialUnitNameEs}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Lookup + Regional Network & Institutional Authority */}
      <main className="flex-1 px-4 pb-12 pt-5 sm:pt-0 sm:-mt-9 relative z-10">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Central Carrier Tracking Card */}
          <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-lg shadow-[0_8px_24px_rgba(15,23,42,0.08)] overflow-hidden">
            {/* Country Tabs Strip at Top of Card */}
            <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600">
                País de consulta:
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {PUBLIC_COUNTRY_ORDER.map((code) => {
                  const c = COUNTRY_OPERATIONS_ES[code];
                  const active = selectedCountry === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setSelectedCountry(code)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0F172A] text-white border-[#0F172A] font-semibold'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {c.flag} {c.nameEs}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-6 sm:p-7 space-y-4">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Seguimiento oficial de envíos · {countryOp.nameEs}
                </p>
                <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                  Consulte el estado de su guía
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                  Ingrese el código asignado a su orden comercial para consultar los eventos de clasificación, ubicación en ruta y ventana estimada de entrega en domicilio.
                </p>
              </div>

              <PublicSearchForm primaryColor={primaryColor} />
            </div>

            <div className="px-6 sm:px-7 py-3 bg-slate-50/90 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="truncate">
                <strong>Planta central:</strong> {countryOp.nationalHubEs}
              </span>
              <span className="text-slate-400 shrink-0">{countryOp.timezoneLabelEs}</span>
            </div>
          </div>

          {/* Regional Coverage & Operational Specifications for Selected Country */}
          <section
            aria-label={`Operación nacional en ${countryOp.nameEs}`}
            className="bg-white border border-slate-200 rounded-lg shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-base">{countryOp.flag}</span>
                <div>
                  <h2 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Red de Distribución y Estándares Operativos — {countryOp.nameEs}
                  </h2>
                  <p className="text-[11px] text-slate-500">{countryOp.territorialScopeEs}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openSection('cobertura-paises')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F172A] hover:underline cursor-pointer"
                >
                  <span>Ficha técnica regional</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4 divide-y md:divide-y-0 md:divide-x divide-slate-100">
              {/* Col 1: Coverage & Nodes */}
              <div className="space-y-2 pt-3 md:pt-0 first:pt-0">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <MapPin className="w-3.5 h-3.5 text-slate-700" />
                  Nodos Troncales ({countryOp.code})
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {countryOp.coverageSummaryEs}.
                </p>
                <ul className="space-y-1 pt-1">
                  {countryOp.regionalNodesEs.slice(0, 3).map((node) => (
                    <li key={node} className="flex items-center gap-1.5 text-[11px] text-slate-700">
                      <CheckCircle2 className="w-3 h-3 text-emerald-700 shrink-0" />
                      <span className="truncate">{node}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Col 2: Transit Windows */}
              <div className="space-y-2 pt-3 md:pt-0 md:pl-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-slate-700" />
                  Plazos de Distribución
                </span>
                <div className="space-y-1.5 text-xs text-slate-600">
                  <p>
                    <strong className="text-slate-900">Urbano / Capital:</strong>{' '}
                    {countryOp.slaUrbanEs}
                  </p>
                  <p>
                    <strong className="text-slate-900">Corredor Regional:</strong>{' '}
                    {countryOp.slaRegionalEs}
                  </p>
                  <p>
                    <strong className="text-slate-900">Interior / Red Asociada:</strong>{' '}
                    {countryOp.slaExtendedEs}
                  </p>
                </div>
              </div>

              {/* Col 3: Delivery & Privacy Governance */}
              <div className="space-y-2 pt-3 md:pt-0 md:pl-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Lock className="w-3.5 h-3.5 text-slate-700" />
                  Custodia y Privacidad Legal
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Protocolo de hasta 3 intentos de entrega en domicilio y resguardo de identidad conforme a{' '}
                  <span className="font-medium text-slate-800">{countryOp.privacyLawEs}</span>.
                </p>
                <button
                  type="button"
                  onClick={openSidebar}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F172A] hover:underline pt-0.5 cursor-pointer"
                >
                  <span>Explorar menú institucional completo</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          </section>

          {/* 3 Corporate Pillars — Enterprise Postal Credibility */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <button
              type="button"
              onClick={() => openSection('quienes-somos')}
              className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-4 text-left space-y-1.5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="w-8 h-8 rounded-md bg-slate-100 group-hover:bg-[#0F172A] group-hover:text-white text-slate-800 flex items-center justify-center transition-colors">
                  <Building2 className="w-4 h-4" />
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-700" />
              </div>
              <h3 className="text-xs font-semibold text-slate-900 pt-1">
                Quiénes Somos e Infraestructura
              </h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Conozca nuestra red de clasificación óptica, centros de consolidación y operación regional en América Latina.
              </p>
            </button>

            <button
              type="button"
              onClick={() => openSection('protocolo-entregas')}
              className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-4 text-left space-y-1.5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="w-8 h-8 rounded-md bg-slate-100 group-hover:bg-[#0F172A] group-hover:text-white text-slate-800 flex items-center justify-center transition-colors">
                  <Truck className="w-4 h-4" />
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-700" />
              </div>
              <h3 className="text-xs font-semibold text-slate-900 pt-1">
                Protocolo de Entregas y Última Milla
              </h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Normativa sobre intentos en domicilio, custodia en agencia local y enlaces con transportadoras regionales.
              </p>
            </button>

            <button
              type="button"
              onClick={() => openSection('terminos-condiciones')}
              className="bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-4 text-left space-y-1.5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <div className="w-8 h-8 rounded-md bg-slate-100 group-hover:bg-[#0F172A] group-hover:text-white text-slate-800 flex items-center justify-center transition-colors">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-700" />
              </div>
              <h3 className="text-xs font-semibold text-slate-900 pt-1">
                Políticas, Términos y Privacidad
              </h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Consulte las condiciones generales de transporte, protección de datos personales y protocolo de garantías.
              </p>
            </button>
          </section>
        </div>
      </main>
    </>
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
