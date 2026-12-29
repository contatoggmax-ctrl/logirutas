'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Menu,
  X,
  Box,
  Search,
  Building2,
  Globe2,
  Truck,
  HelpCircle,
  FileText,
  ShieldCheck,
  RotateCcw,
  Lock,
  ChevronRight,
  MapPin,
  Clock,
  CheckCircle2
} from 'lucide-react';
import { CountryCode } from '@/lib/types';
import {
  CORPORATE_SECTIONS_ES,
  COUNTRY_OPERATIONS_ES,
  CorporateSectionId,
  FOOTER_LEGAL_LINKS_ES,
  PUBLIC_COUNTRY_ORDER
} from '@/lib/constants/corporateContentEs';

interface PublicCorporateContextValue {
  selectedCountry: CountryCode;
  setSelectedCountry: (code: CountryCode) => void;
  openSection: (id: CorporateSectionId) => void;
  openSidebar: () => void;
}

const PublicCorporateContext = createContext<PublicCorporateContextValue>({
  selectedCountry: 'AR',
  setSelectedCountry: () => {},
  openSection: () => {},
  openSidebar: () => {}
});

export function usePublicCorporate() {
  return useContext(PublicCorporateContext);
}

const OFFICIAL_INSTAGRAM_URL =
  'https://www.instagram.com/logirutas?lqvp=NTVxM2lxdzU2czJi&utm_source=qr';

function InstagramGlyph({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

const SECTION_ICONS: Record<CorporateSectionId, React.ComponentType<{ className?: string }>> = {
  'quienes-somos': Building2,
  'cobertura-paises': Globe2,
  'protocolo-entregas': Truck,
  'glosario-faq': HelpCircle,
  'terminos-condiciones': FileText,
  'politica-privacidad': Lock,
  'politica-reembolsos': RotateCcw,
  'normativa-seguridad': ShieldCheck
};

export function PublicCorporateShell({
  brandName,
  primaryColor = '#0f172a',
  logoUrl,
  initialCountry = 'AR',
  showNewSearchLink = false,
  children
}: {
  brandName: string;
  primaryColor?: string;
  logoUrl?: string | null;
  initialCountry?: CountryCode;
  showNewSearchLink?: boolean;
  children: React.ReactNode;
}) {
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(initialCountry);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<CorporateSectionId | null>(null);

  useEffect(() => {
    setSelectedCountry(initialCountry);
  }, [initialCountry]);

  // Lock body scroll when drawer or corporate reader is open
  useEffect(() => {
    if (sidebarOpen || activeSectionId) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [sidebarOpen, activeSectionId]);

  const activeCountryOp = COUNTRY_OPERATIONS_ES[selectedCountry] || COUNTRY_OPERATIONS_ES.AR;
  const activeSection = useMemo(
    () => CORPORATE_SECTIONS_ES.find((s) => s.id === activeSectionId) || null,
    [activeSectionId]
  );

  const openSection = (id: CorporateSectionId) => {
    setSidebarOpen(false);
    setActiveSectionId(id);
  };

  const ctxValue = useMemo<PublicCorporateContextValue>(
    () => ({
      selectedCountry,
      setSelectedCountry,
      openSection,
      openSidebar: () => setSidebarOpen(true)
    }),
    [selectedCountry]
  );

  const companySections = CORPORATE_SECTIONS_ES.filter(
    (s) => s.category === 'EMPRESA' || s.category === 'OPERACION'
  );
  const legalSections = CORPORATE_SECTIONS_ES.filter((s) => s.category === 'LEGAL');
  const displayBrand = brandName?.trim() || 'LogiRutas';
  const currentYear = new Date().getFullYear();

  return (
    <PublicCorporateContext.Provider value={ctxValue}>
      <div className="min-h-screen flex flex-col bg-[#F4F6F9] text-slate-900">
        {/* Top Institutional Utility Strip (Dark Navy — Postal Carrier Authority) */}
        <div className="w-full bg-[#0B192C] text-slate-300 border-b border-slate-800/80 text-[11px]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate text-slate-200 font-medium">
                Portal Oficial de Trazabilidad Postal y Distribución Logística
              </span>
            </div>

            <div className="hidden md:flex items-center gap-3 shrink-0 text-slate-400">
              <button
                type="button"
                onClick={() => openSection('quienes-somos')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Quiénes Somos
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => openSection('cobertura-paises')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Red Regional
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => openSection('protocolo-entregas')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Normativa de Entregas
              </button>
            </div>
          </div>
        </div>

        {/* Main Corporate Header with Left Sidebar Menu Button + Brand + Country Selector */}
        <header className="w-full bg-white border-b border-slate-200 sticky top-0 z-30 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              {/* Left Institutional Menu Trigger */}
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Abrir menú institucional"
                className="inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-md border border-slate-200 bg-slate-50 hover:bg-[#0F172A] hover:text-white hover:border-[#0F172A] text-slate-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
                <span className="hidden sm:inline">Menú Institucional</span>
              </button>

              <Link href="/" className="flex items-center gap-2 min-w-0">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={displayBrand}
                    className="h-9 sm:h-11 w-auto max-w-[190px] sm:max-w-[220px] object-contain"
                  />
                ) : (
                  <>
                    <div
                      style={{ backgroundColor: primaryColor || '#0f172a' }}
                      className="w-7 h-7 rounded flex items-center justify-center text-white shrink-0"
                    >
                      <Box className="w-4 h-4" />
                    </div>
                    <span className="font-semibold text-sm sm:text-base tracking-tight text-slate-900 truncate">
                      {displayBrand}
                    </span>
                  </>
                )}
              </Link>
            </div>

            {/* Right Controls: Active Country Selector + Optional "Nueva consulta" (Zero WhatsApp/Contact!) */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 h-8">
                <Globe2 className="w-3.5 h-3.5 text-slate-500 mr-1.5 hidden sm:inline" />
                <select
                  aria-label="Seleccionar país de operación"
                  value={selectedCountry}
                  onChange={(e) => setSelectedCountry(e.target.value as CountryCode)}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer pr-1"
                >
                  {PUBLIC_COUNTRY_ORDER.map((code) => {
                    const c = COUNTRY_OPERATIONS_ES[code];
                    return (
                      <option key={code} value={code}>
                        {c.flag} {c.nameEs} ({c.code})
                      </option>
                    );
                  })}
                </select>
              </div>

              {showNewSearchLink && (
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 hover:text-slate-950 transition-colors"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Nueva consulta</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <div className="flex-1 flex flex-col">{children}</div>

        {/* Professional Enterprise Footer — Slate / Deep Navy, Small Typography, ZERO Contact Info */}
        <footer className="bg-[#0F172A] text-slate-400 border-t border-slate-800 mt-auto">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-4">
            {/* Top Row: Brand Identity & Active Regional Division */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3.5 border-b border-slate-800/90">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-200">
                  <Box className="w-3 h-3" />
                </div>
                <span className="text-xs font-semibold text-slate-200 tracking-tight">
                  {displayBrand}
                </span>
                <span className="text-[11px] text-slate-500">·</span>
                <span className="text-[11px] text-slate-400">
                  Red de Clasificación, Transporte y Trazabilidad de Última Milla
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400">
                <a
                  href={OFFICIAL_INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram oficial de LogiRutas"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-700 bg-slate-800/70 hover:bg-slate-800 hover:border-slate-500 text-[11px] font-sans font-medium text-slate-200 hover:text-white transition-colors"
                >
                  <InstagramGlyph className="w-3.5 h-3.5 text-slate-300" />
                  <span>@logirutas</span>
                </a>

                {PUBLIC_COUNTRY_ORDER.map((code) => {
                  const c = COUNTRY_OPERATIONS_ES[code];
                  const active = selectedCountry === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setSelectedCountry(code);
                        openSection('cobertura-paises');
                      }}
                      className={`px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-800 text-white border-slate-600 font-semibold'
                          : 'bg-transparent text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {c.flag} {c.code}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Middle Row: Policies, Terms & Corporate Links (Small Slate / Navy Links) */}
            <nav
              aria-label="Enlaces institucionales y legales"
              className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-400"
            >
              {FOOTER_LEGAL_LINKS_ES.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => openSection(link.id)}
                  className="hover:text-slate-200 underline-offset-4 hover:underline transition-colors cursor-pointer text-left"
                >
                  {link.labelEs}
                </button>
              ))}
            </nav>

            {/* Bottom Row: Copyright & Regulatory Notice (Zero phone/email/whatsapp) */}
            <div className="pt-2 border-t border-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px] text-slate-500">
              <span>
                © {currentYear} {displayBrand}. Todos los derechos reservados.
              </span>
              <span className="text-[10px] text-slate-500">
                Información protegida conforme a la normativa de privacidad vigente en Argentina, Chile, Colombia y México.
              </span>
            </div>
          </div>
        </footer>

        {/* LEFT CORPORATE SIDEBAR DRAWER */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-50 flex"
            role="dialog"
            aria-modal="true"
            aria-label="Menú Institucional"
          >
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
              onClick={() => setSidebarOpen(false)}
            />

            {/* Left Sliding Panel */}
            <aside className="relative z-10 w-[88vw] max-w-[360px] bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col overflow-hidden">
              {/* Drawer Navy Header */}
              <div className="bg-[#0B192C] text-white px-5 py-4 border-b border-slate-800 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                      <Box className="w-4 h-4 text-sky-300" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold tracking-tight truncate">
                        {displayBrand}
                      </p>
                      <p className="text-[10px] text-slate-300 uppercase tracking-wider">
                         Corporativo · América Latina
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    aria-label="Cerrar menú"
                    className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Country Selector Inside Left Sidebar */}
                <div className="mt-4 pt-3 border-t border-slate-800/90 space-y-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Seleccionar país de operación
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PUBLIC_COUNTRY_ORDER.map((code) => {
                      const c = COUNTRY_OPERATIONS_ES[code];
                      const isSelected = selectedCountry === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setSelectedCountry(code)}
                          className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-sky-500/20 border-sky-400/60 text-white font-semibold'
                              : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                          }`}
                        >
                          <span>{c.flag}</span>
                          <span className="truncate">{c.nameEs}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Active Country Summary Card inside Sidebar */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 shrink-0 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-900">
                    {activeCountryOp.flag} Unidad {activeCountryOp.nameEs}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    Ej. {activeCountryOp.guideFormatExample}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-snug">
                  {activeCountryOp.nationalHubEs}
                </p>
                <button
                  type="button"
                  onClick={() => openSection('cobertura-paises')}
                  className="text-[11px] font-semibold text-[#0F172A] hover:underline inline-flex items-center gap-1 pt-0.5 cursor-pointer"
                >
                  <span>Ver cobertura y plazos en {activeCountryOp.nameEs}</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>

              {/* Scrollable Navigation Groups */}
              <div className="flex-1 overflow-y-auto px-3 py-3.5 space-y-5">
                {/* Group 1: Sobre Nuestra Empresa & Operación */}
                <div>
                  <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    Nuestra Empresa y Red Postal
                  </p>
                  <div className="space-y-0.5">
                    {companySections.map((sec) => {
                      const Icon = SECTION_ICONS[sec.id];
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => openSection(sec.id)}
                          className="w-full px-2.5 py-2.5 rounded-md hover:bg-slate-100 text-left flex items-start gap-2.5 transition-colors cursor-pointer group"
                        >
                          <div className="w-7 h-7 rounded-md bg-slate-100 group-hover:bg-[#0F172A] group-hover:text-white text-slate-700 flex items-center justify-center shrink-0 mt-0.5 transition-colors">
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-semibold text-slate-900">
                                {sec.shortTitleEs}
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-800 shrink-0" />
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                              {sec.subtitleEs}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Group 2: Políticas, Términos y Cumplimiento */}
                <div>
                  <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    Políticas, Términos y Marco Legal
                  </p>
                  <div className="space-y-0.5">
                    {legalSections.map((sec) => {
                      const Icon = SECTION_ICONS[sec.id];
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => openSection(sec.id)}
                          className="w-full px-2.5 py-2 rounded-md hover:bg-slate-100 text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#0F172A] shrink-0" />
                            <span className="text-xs font-medium text-slate-700 group-hover:text-slate-950 truncate">
                              {sec.shortTitleEs}
                            </span>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-700 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Drawer Footer Seal — Trust, Security & Official Instagram */}
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 shrink-0 space-y-2">
                <a
                  href={OFFICIAL_INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white hover:border-[#0F172A] flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 hover:text-[#0F172A] transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <InstagramGlyph className="w-4 h-4 text-[#0F172A]" />
                    <span>Instagram Oficial · @logirutas</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </a>

                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Trazabilidad Verificada SSL / TLS</span>
                </div>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  © {currentYear} {displayBrand}. Todos los derechos reservados. Operación auditada en Argentina, Chile, Colombia y México.
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* CORPORATE DOCUMENT & COUNTRY COVERAGE READER MODAL */}
        {activeSection && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={activeSection.fullTitleEs}
          >
            <div className="w-full sm:max-w-3xl bg-white sm:rounded-lg rounded-t-xl border border-slate-200 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
              {/* Modal Top Navy Header */}
              <div className="bg-[#0B192C] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/30">
                      {activeSection.badgeEs}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {displayBrand} · {activeSection.lastUpdatedEs}
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-base font-semibold text-white leading-snug">
                    {activeSection.fullTitleEs}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSectionId(null)}
                  aria-label="Cerrar documento"
                  className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Quick Section & Country Bar Inside Reader */}
              <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-1">
                  {PUBLIC_COUNTRY_ORDER.map((code) => {
                    const c = COUNTRY_OPERATIONS_ES[code];
                    const active = selectedCountry === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setSelectedCountry(code)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {c.flag} {c.nameEs}
                      </button>
                    );
                  })}
                </div>

                <select
                  aria-label="Cambiar sección institucional"
                  value={activeSection.id}
                  onChange={(e) => setActiveSectionId(e.target.value as CorporateSectionId)}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
                >
                  {CORPORATE_SECTIONS_ES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortTitleEs}
                    </option>
                  ))}
                </select>
              </div>

              {/* Scrollable Rich Institutional Document Body */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-slate-700">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed border-l-2 border-[#0F172A] pl-3.5">
                  {activeSection.subtitleEs}
                </p>

                {/* Country Operational Datasheet Card (Highlighted on Cobertura & Privacy/Delivery sections) */}
                {(activeSection.id === 'cobertura-paises' ||
                  activeSection.id === 'quienes-somos' ||
                  activeSection.id === 'protocolo-entregas' ||
                  activeSection.id === 'politica-privacidad') && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                          Ficha Técnica de Operación Nacional
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {activeCountryOp.flag} {activeCountryOp.officialUnitNameEs}
                        </h3>
                      </div>
                      <span className="font-mono text-[11px] bg-white border border-slate-200 text-slate-700 px-2.5 py-1 rounded">
                        Guía ejemplo: {activeCountryOp.guideFormatExample}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="bg-white rounded border border-slate-200/90 p-3 space-y-1">
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          <MapPin className="w-3 h-3 text-slate-600" />
                          Centro Principal &amp; Alcance
                        </span>
                        <p className="font-semibold text-slate-900">
                          {activeCountryOp.nationalHubEs}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {activeCountryOp.coverageSummaryEs} ({activeCountryOp.territorialScopeEs})
                        </p>
                      </div>

                      <div className="bg-white rounded border border-slate-200/90 p-3 space-y-1">
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          <Clock className="w-3 h-3 text-slate-600" />
                          Tiempos Operativos Estimados
                        </span>
                        <p className="text-[11px] text-slate-700">
                          <strong>Urbano / Metropolitano:</strong> {activeCountryOp.slaUrbanEs}
                        </p>
                        <p className="text-[11px] text-slate-700">
                          <strong>Regional Troncal:</strong> {activeCountryOp.slaRegionalEs}
                        </p>
                        <p className="text-[11px] text-slate-700">
                          <strong>Interior / Red Asociada:</strong> {activeCountryOp.slaExtendedEs}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Nodos Regionales de Clasificación en {activeCountryOp.nameEs}
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {activeCountryOp.regionalNodesEs.map((node) => (
                          <div
                            key={node}
                            className="flex items-center gap-1.5 text-[11px] text-slate-700 bg-white border border-slate-200/70 rounded px-2.5 py-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span className="truncate">{node}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/80 text-[11px] text-slate-500 space-y-0.5">
                      <p>
                        <strong className="text-slate-700">Huso horario oficial:</strong>{' '}
                        {activeCountryOp.timezoneLabelEs}
                      </p>
                      <p>
                        <strong className="text-slate-700">Marco de protección de datos:</strong>{' '}
                        {activeCountryOp.privacyLawEs}
                      </p>
                      <p>{activeCountryOp.customsAndPostalNoteEs}</p>
                    </div>
                  </div>
                )}

                {/* Structured Document Articles */}
                <div className="space-y-4">
                  {activeSection.blocksEs.map((block) => (
                    <section key={block.headingEs} className="space-y-2">
                      <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                        {block.headingEs}
                      </h3>
                      {block.paragraphsEs.map((p, idx) => (
                        <p key={idx} className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                          {p}
                        </p>
                      ))}
                      {block.bulletsEs && block.bulletsEs.length > 0 && (
                        <ul className="space-y-1.5 pt-1 pl-1">
                          {block.bulletsEs.map((b, bIdx) => (
                            <li
                              key={bIdx}
                              className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[#0F172A] mt-1.5 shrink-0" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] text-slate-500">
                  © {currentYear} {displayBrand} · Todos los derechos reservados
                </span>
                <button
                  type="button"
                  onClick={() => setActiveSectionId(null)}
                  className="h-8 px-4 rounded-md bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cerrar y volver
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PublicCorporateContext.Provider>
  );
}
