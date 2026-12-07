import React from 'react';
import { redirect } from 'next/navigation';
import { Box } from 'lucide-react';
import { getPortalSettings } from '@/lib/db/queries';
import { PublicSearchForm } from '@/components/public/PublicSearchForm';

export const dynamic = 'force-dynamic';

export default async function PublicHomePage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const shopParam = typeof sp.shop === 'string' ? sp.shop.trim() : '';
  const hmacParam = typeof sp.hmac === 'string' ? sp.hmac.trim() : '';

  // Intercept Shopify Dev Dashboard "Install app" / Custom Distribution launch on application_url
  if (shopParam && hmacParam && shopParam.includes('.myshopify.com')) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (typeof v === 'string') qs.set(k, v);
    }
    redirect(`/api/shopify/install?${qs.toString()}`);
  }

  const settings = await getPortalSettings();

  const whatsappHref = settings.supportWhatsapp
    ? `https://wa.me/${settings.supportWhatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(
        'Hola, deseo realizar una consulta sobre mi número de guía.'
      )}`
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Corporate Carrier Top Bar */}
      <header className="w-full bg-white border-b border-slate-200 relative z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 sm:h-[72px] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={settings.brandName}
                className="h-11 sm:h-12 w-auto max-w-[240px] object-contain"
              />
            ) : (
              <>
                <div
                  style={{ backgroundColor: settings.primaryColor || '#0f172a' }}
                  className="w-7 h-7 rounded flex items-center justify-center text-white"
                >
                  <Box className="w-4 h-4" />
                </div>
                <span className="font-semibold text-sm sm:text-base tracking-tight text-slate-900">
                  {settings.brandName}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span className="hidden sm:inline font-mono text-[11px] tracking-wider text-slate-400">
              AR · CL · CO · MX
            </span>
            {whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                Atención al cliente
              </a>
            ) : settings.supportEmail ? (
              <a
                href={`mailto:${settings.supportEmail}`}
                className="font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                Contacto
              </a>
            ) : null}
          </div>
        </div>
      </header>

      {/* Hero Fleet Banner Directly Below Header */}
      <section className="w-full bg-slate-900 border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto relative overflow-hidden">
          <img
            src="/banner-logirutas.jpg"
            alt={`${settings.brandName} — Flota y centro de distribución`}
            className="w-full h-44 sm:h-64 md:h-72 object-cover object-top block"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-transparent" />
        </div>
      </section>

      {/* Focused Carrier Lookup Container */}
      <main className="flex-1 px-4 pb-10 pt-5 sm:pt-0 sm:-mt-10 relative z-10">
        <div className="w-full max-w-xl mx-auto">
          <div className="bg-white border border-slate-200 rounded-lg shadow-[0_6px_20px_rgba(15,23,42,0.07)] overflow-hidden">
            <div className="p-6 sm:p-7 space-y-4">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Seguimiento de envíos
                </p>
                <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
                  Consulte el estado de su guía
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                  Ingrese el código de seguimiento asignado a su orden para visualizar el historial operativo y la fecha estimada de entrega.
                </p>
              </div>

              <PublicSearchForm primaryColor={settings.primaryColor} />
            </div>

            <div className="px-6 sm:px-7 py-3 bg-slate-50/80 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>Cobertura regional: Argentina, Chile, Colombia y México</span>
              <span className="text-slate-400">Trazabilidad logística en línea</span>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white py-4">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>© {new Date().getFullYear()} {settings.brandName}</span>
          <span>Sistema de Trazabilidad y Distribución Logística</span>
        </div>
      </footer>
    </div>
  );
}
