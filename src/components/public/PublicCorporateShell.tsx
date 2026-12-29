'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import Link from 'next/link';
import {
  Menu,
  X,
  Search,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  ArrowUpRight
} from 'lucide-react';
import { CountryCode } from '@/lib/types';
import {
  CORPORATE_SECTIONS_ES,
  COUNTRY_OPERATIONS_ES,
  CorporateSectionId,
  PUBLIC_COUNTRY_ORDER
} from '@/lib/constants/corporateContentEs';
import { CountryFlagSvg } from '@/components/ui/CountryFlagSvg';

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
      strokeWidth="1.8"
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

export function PublicCorporateShell({
  brandName,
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
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const countryMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelectedCountry(initialCountry);
  }, [initialCountry]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        countryMenuRef.current &&
        !countryMenuRef.current.contains(e.target as Node)
      ) {
        setCountryMenuOpen(false);
      }
    };
    if (countryMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [countryMenuOpen]);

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

  const activeCountryOp =
    COUNTRY_OPERATIONS_ES[selectedCountry] || COUNTRY_OPERATIONS_ES.AR;
  const activeSection = useMemo(
    () => CORPORATE_SECTIONS_ES.find((s) => s.id === activeSectionId) || null,
    [activeSectionId]
  );

  const openSection = (id: CorporateSectionId) => {
    setSidebarOpen(false);
    setCountryMenuOpen(false);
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
  const legalSections = CORPORATE_SECTIONS_ES.filter(
    (s) => s.category === 'LEGAL'
  );

  const displayBrand = brandName?.trim() || 'LogiRutas';
  const effectiveLogo = logoUrl?.trim() || '/logo-logirutas.png';
  const currentYear = new Date().getFullYear();

  return (
    <PublicCorporateContext.Provider value={ctxValue}>
      <div className="min-h-screen flex flex-col bg-[#F4F5F7] text-[#0C1726]">
        {/* Architectural Top Accent Bar */}
        <div className="h-[3px] w-full bg-[#0C1726]" />

        {/* Single Unified Swiss-Grid Corporate Header */}
        <header className="w-full bg-white border-b border-slate-200/90 sticky top-0 z-30">
          <div className="max-w-[1080px] mx-auto px-5 sm:px-8 h-[68px] flex items-center justify-between gap-4">
            {/* Left: Menu Trigger + Official Logo */}
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Abrir menú institucional"
                className="inline-flex items-center gap-2 h-9 px-3 rounded border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[#0C1726] text-xs font-semibold tracking-tight transition-colors cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4 text-slate-700" />
                <span>Menú</span>
              </button>

              <span className="hidden sm:block h-5 w-px bg-slate-200" aria-hidden="true" />

              <Link href="/" className="flex items-center min-w-0 py-1">
                <img
                  src={effectiveLogo}
                  alt={`${displayBrand} — Rastreo y Transporte`}
                  className="h-8 sm:h-9 w-auto max-w-[175px] sm:max-w-[205px] object-contain block"
                />
              </Link>
            </div>

            {/* Center/Right Desktop Direct Institutional Links + SVG Country Dropdown */}
            <div className="flex items-center gap-2 sm:gap-5 shrink-0">
              <nav
                aria-label="Navegación corporativa principal"
                className="hidden lg:flex items-center gap-5 text-xs font-medium text-slate-600"
              >
                <button
                  type="button"
                  onClick={() => openSection('quienes-somos')}
                  className="hover:text-[#0C1726] transition-colors cursor-pointer"
                >
                  Quiénes Somos
                </button>
                <button
                  type="button"
                  onClick={() => openSection('cobertura-paises')}
                  className="hover:text-[#0C1726] transition-colors cursor-pointer"
                >
                  Red Regional
                </button>
                <button
                  type="button"
                  onClick={() => openSection('protocolo-entregas')}
                  className="hover:text-[#0C1726] transition-colors cursor-pointer"
                >
                  Protocolo de Entregas
                </button>
                <button
                  type="button"
                  onClick={() => openSection('terminos-condiciones')}
                  className="hover:text-[#0C1726] transition-colors cursor-pointer"
                >
                  Normativa
                </button>
              </nav>

              <span className="hidden lg:block h-4 w-px bg-slate-200" aria-hidden="true" />

              {/* Custom SVG Country Picker (Zero OS Emojis) */}
              <div ref={countryMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setCountryMenuOpen((v) => !v)}
                  aria-label="Seleccionar unidad nacional"
                  aria-expanded={countryMenuOpen}
                  className="inline-flex items-center gap-2 h-9 px-3 rounded border border-slate-200 bg-slate-50/70 hover:bg-slate-100/80 text-xs font-semibold text-[#0C1726] transition-colors cursor-pointer"
                >
                  <CountryFlagSvg code={selectedCountry} className="w-[18px] h-[13px]" />
                  <span className="hidden sm:inline">{activeCountryOp.nameEs}</span>
                  <span className="sm:hidden font-mono">{activeCountryOp.code}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {countryMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-md bg-white border border-slate-200 shadow-carrier-lg py-1 z-40">
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                      Jurisdicción Operativa
                    </div>
                    {PUBLIC_COUNTRY_ORDER.map((code) => {
                      const c = COUNTRY_OPERATIONS_ES[code];
                      const active = selectedCountry === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            setSelectedCountry(code);
                            setCountryMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2 flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-100/90 font-semibold text-[#0C1726]'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <CountryFlagSvg code={code} className="w-[18px] h-[13px]" />
                            <span>{c.nameEs}</span>
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {c.code}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {showNewSearchLink && (
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-[#0C1726] hover:bg-[#16263d] text-white text-xs font-medium transition-colors"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Nueva consulta</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Main Page Surface */}
        <div className="flex-1 flex flex-col">{children}</div>

        {/* Enterprise Navy Footer — Master 1080px Grid, Zero Contact Phone/WhatsApp/Email */}
        <footer className="bg-[#0C1726] text-slate-400 border-t border-slate-800/90 mt-auto">
          <div className="max-w-[1080px] mx-auto px-5 sm:px-8 py-9">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-7 border-b border-slate-800/80">
              {/* Brand Column */}
              <div className="md:col-span-5 space-y-3">
                <div className="inline-flex items-center bg-white rounded px-2.5 py-1.5">
                  <img
                    src={effectiveLogo}
                    alt={displayBrand}
                    className="h-6 w-auto object-contain block"
                  />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
                  Operador regional de clasificación automatizada, transporte troncal y trazabilidad certificada de última milla para comercio electrónico en América Latina.
                </p>
                <div className="pt-0.5">
                  <a
                    href={OFFICIAL_INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
                  >
                    <InstagramGlyph className="w-3.5 h-3.5 text-slate-400" />
                    <span>@logirutas</span>
                    <ArrowUpRight className="w-3 h-3 text-slate-500" />
                  </a>
                </div>
              </div>

              {/* Column 2: Institucional & Red */}
              <div className="md:col-span-3 space-y-2.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-200">
                  Empresa y Operación
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {companySections.map((sec) => (
                    <li key={sec.id}>
                      <button
                        type="button"
                        onClick={() => openSection(sec.id)}
                        className="text-slate-400 hover:text-white transition-colors cursor-pointer text-left"
                      >
                        {sec.shortTitleEs}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Column 3: Políticas y Términos */}
              <div className="md:col-span-4 space-y-2.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-200">
                  Marco Legal y Políticas
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {legalSections.map((sec) => (
                    <li key={sec.id}>
                      <button
                        type="button"
                        onClick={() => openSection(sec.id)}
                        className="text-slate-400 hover:text-white transition-colors cursor-pointer text-left"
                      >
                        {sec.shortTitleEs}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Bottom Legal & Jurisdictions Bar */}
            <div className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-slate-500">
              <span>
                © {currentYear} {displayBrand}. Todos los derechos reservados.
              </span>

              <div className="flex flex-wrap items-center gap-3">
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
                      className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'text-slate-200 font-medium'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <CountryFlagSvg code={code} className="w-3.5 h-2.5" />
                      <span>{c.nameEs}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </footer>

        {/* LEFT CORPORATE SIDEBAR DRAWER — Clean Editorial Hierarchy */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-50 flex"
            role="dialog"
            aria-modal="true"
            aria-label="Menú Institucional"
          >
            <div
              className="fixed inset-0 bg-[#0C1726]/55 backdrop-blur-sm"
              onClick={() => setSidebarOpen(false)}
            />

            <aside className="relative z-10 w-[88vw] max-w-[350px] bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col overflow-hidden">
              {/* Top Brand Header */}
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <img
                  src={effectiveLogo}
                  alt={displayBrand}
                  className="h-8 w-auto max-w-[180px] object-contain block"
                />
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Cerrar menú"
                  className="p-1.5 rounded text-slate-400 hover:text-[#0C1726] hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Country Selector Matrix (SVG Flags) */}
              <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200 space-y-2.5 shrink-0">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    País de Operación
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {activeCountryOp.code}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {PUBLIC_COUNTRY_ORDER.map((code) => {
                    const c = COUNTRY_OPERATIONS_ES[code];
                    const isSelected = selectedCountry === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setSelectedCountry(code)}
                        className={`h-8 px-2.5 rounded text-xs flex items-center gap-2 border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#0C1726] border-[#0C1726] text-white font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <CountryFlagSvg code={code} className="w-4 h-3" />
                        <span className="truncate">{c.nameEs}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span className="truncate">{activeCountryOp.nationalHubEs}</span>
                  <button
                    type="button"
                    onClick={() => openSection('cobertura-paises')}
                    className="font-semibold text-[#0C1726] hover:underline shrink-0 cursor-pointer"
                  >
                    Ver red →
                  </button>
                </div>
              </div>

              {/* Editorial Navigation List — Zero Clutter */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    Nuestra Empresa y Operación
                  </p>
                  <div className="divide-y divide-slate-100 border-y border-slate-100">
                    {companySections.map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => openSection(sec.id)}
                        className="w-full py-2.5 text-left flex items-center justify-between gap-2 text-xs font-medium text-slate-800 hover:text-[#0C1726] group cursor-pointer"
                      >
                        <span className="group-hover:translate-x-0.5 transition-transform">
                          {sec.shortTitleEs}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#0C1726] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    Políticas, Términos y Marco Legal
                  </p>
                  <div className="divide-y divide-slate-100 border-y border-slate-100">
                    {legalSections.map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => openSection(sec.id)}
                        className="w-full py-2.5 text-left flex items-center justify-between gap-2 text-xs text-slate-600 hover:text-[#0C1726] group cursor-pointer"
                      >
                        <span className="group-hover:translate-x-0.5 transition-transform">
                          {sec.shortTitleEs}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#0C1726] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Drawer Footer: Official Instagram & Compliance */}
              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 space-y-2.5 shrink-0">
                <a
                  href={OFFICIAL_INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between text-xs font-semibold text-[#0C1726] hover:underline"
                >
                  <span className="inline-flex items-center gap-2">
                    <InstagramGlyph className="w-3.5 h-3.5 text-slate-700" />
                    <span>Instagram Oficial · @logirutas</span>
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                </a>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                  <span>© {currentYear} {displayBrand}. Todos los derechos reservados.</span>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* CORPORATE DOCUMENT & REGULATORY READER MODAL */}
        {activeSection && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0C1726]/60 backdrop-blur-sm p-0 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={activeSection.fullTitleEs}
          >
            <div className="w-full sm:max-w-3xl bg-white sm:rounded-md rounded-t-lg border border-slate-200 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
              {/* Clean Document Header */}
              <div className="px-6 py-4 bg-[#0C1726] text-white flex items-start justify-between gap-4 shrink-0">
                <div className="space-y-1 min-w-0">
                  <p className="text-[10px] font-mono uppercase tracking-[0.1em] text-slate-400">
                    {displayBrand} · {activeSection.badgeEs} · {activeSection.lastUpdatedEs}
                  </p>
                  <h2 className="text-sm sm:text-base font-semibold text-white leading-snug">
                    {activeSection.fullTitleEs}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSectionId(null)}
                  aria-label="Cerrar documento"
                  className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Jurisdiction & Section Selector Bar */}
              <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {PUBLIC_COUNTRY_ORDER.map((code) => {
                    const c = COUNTRY_OPERATIONS_ES[code];
                    const active = selectedCountry === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setSelectedCountry(code)}
                        className={`h-7 px-2.5 rounded text-[11px] inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0C1726] text-white border-[#0C1726] font-semibold'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <CountryFlagSvg code={code} className="w-3.5 h-2.5" />
                        <span>{c.nameEs}</span>
                      </button>
                    );
                  })}
                </div>

                <select
                  aria-label="Cambiar documento institucional"
                  value={activeSection.id}
                  onChange={(e) =>
                    setActiveSectionId(e.target.value as CorporateSectionId)
                  }
                  className="h-7 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#0C1726] focus:outline-none"
                >
                  {CORPORATE_SECTIONS_ES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortTitleEs}
                    </option>
                  ))}
                </select>
              </div>

              {/* Document Body */}
              <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6 text-slate-700">
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed border-l-2 border-[#0C1726] pl-3.5">
                  {activeSection.subtitleEs}
                </p>

                {(activeSection.id === 'cobertura-paises' ||
                  activeSection.id === 'quienes-somos' ||
                  activeSection.id === 'protocolo-entregas' ||
                  activeSection.id === 'politica-privacidad') && (
                  <div className="rounded border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CountryFlagSvg
                          code={activeCountryOp.code}
                          className="w-[18px] h-[13px]"
                        />
                        <h3 className="text-xs font-semibold text-[#0C1726]">
                          {activeCountryOp.officialUnitNameEs}
                        </h3>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">
                        Formato: {activeCountryOp.guideFormatExample}
                      </span>
                    </div>

                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-b border-slate-100">
                      <div className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                          Planta Central y Cobertura
                        </span>
                        <p className="font-semibold text-[#0C1726]">
                          {activeCountryOp.nationalHubEs}
                        </p>
                        <p className="text-slate-600 leading-relaxed">
                          {activeCountryOp.coverageSummaryEs} ({activeCountryOp.territorialScopeEs}).
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                          Estándares de Tránsito (SLA)
                        </span>
                        <p className="text-slate-700">
                          <strong className="text-[#0C1726]">Urbano:</strong>{' '}
                          {activeCountryOp.slaUrbanEs}
                        </p>
                        <p className="text-slate-700">
                          <strong className="text-[#0C1726]">Troncal:</strong>{' '}
                          {activeCountryOp.slaRegionalEs}
                        </p>
                        <p className="text-slate-700">
                          <strong className="text-[#0C1726]">Interior:</strong>{' '}
                          {activeCountryOp.slaExtendedEs}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 py-3 bg-white space-y-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                        Nodos Regionales Homologados
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-700">
                        {activeCountryOp.regionalNodesEs.map((node) => (
                          <div key={node} className="flex items-center gap-2 py-0.5">
                            <span className="w-1 h-1 rounded-full bg-[#0C1726] shrink-0" />
                            <span className="truncate">{node}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 space-y-0.5">
                      <p>
                        <strong className="text-slate-700">Huso horario:</strong>{' '}
                        {activeCountryOp.timezoneLabelEs}
                      </p>
                      <p>
                        <strong className="text-slate-700">Marco regulatorio:</strong>{' '}
                        {activeCountryOp.privacyLawEs}
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-5">
                  {activeSection.blocksEs.map((block) => (
                    <section key={block.headingEs} className="space-y-2">
                      <h3 className="text-xs sm:text-sm font-semibold text-[#0C1726]">
                        {block.headingEs}
                      </h3>
                      {block.paragraphsEs.map((p, idx) => (
                        <p
                          key={idx}
                          className="text-xs sm:text-[13px] text-slate-600 leading-relaxed"
                        >
                          {p}
                        </p>
                      ))}
                      {block.bulletsEs && block.bulletsEs.length > 0 && (
                        <ul className="space-y-1.5 pt-1">
                          {block.bulletsEs.map((b, bIdx) => (
                            <li
                              key={bIdx}
                              className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed"
                            >
                              <span className="w-1 h-1 rounded-full bg-[#0C1726] mt-2 shrink-0" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              </div>

              <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] text-slate-500">
                  © {currentYear} {displayBrand}. Todos los derechos reservados.
                </span>
                <button
                  type="button"
                  onClick={() => setActiveSectionId(null)}
                  className="h-8 px-4 rounded bg-[#0C1726] hover:bg-[#16263d] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PublicCorporateContext.Provider>
  );
}
