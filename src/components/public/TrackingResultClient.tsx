'use client';

import React from 'react';
import {
  Copy,
  Check,
  Package,
  RotateCcw,
  AlertTriangle,
  ShieldCheck,
  FileText
} from 'lucide-react';
import { PublicTrackingData } from '@/lib/types';
import { COUNTRIES } from '@/lib/constants/countries';
import { PUBLIC_STEPPER_STEPS, STATUS_METADATA } from '@/lib/constants/statuses';
import { formatFullDayEs, formatShortDateEs } from '@/lib/utils/dates';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { RefundBotModal } from '@/components/public/RefundBotModal';
import { PublicCorporateShell, usePublicCorporate } from '@/components/public/PublicCorporateShell';

function formatCompactTimestampEs(iso: string, timezone: string): { date: string; time: string } {
  try {
    const d = new Date(iso);
    const date = new Intl.DateTimeFormat('es-419', {
      timeZone: timezone,
      day: '2-digit',
      month: 'short'
    })
      .format(d)
      .replace('.', '');
    const time = new Intl.DateTimeFormat('es-419', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(d);
    return { date, time };
  } catch {
    return { date: '--', time: '--:--' };
  }
}

function TrackingResultInner({ data }: { data: PublicTrackingData }) {
  const { toast } = useToast();
  const { openSection } = usePublicCorporate();
  const [copied, setCopied] = React.useState(false);
  const [refundModalOpen, setRefundModalOpen] = React.useState(false);
  const [currentRefund, setCurrentRefund] = React.useState(data.refund || null);

  const country = COUNTRIES[data.countryCode] || COUNTRIES.MX;
  const statusMeta = STATUS_METADATA[data.currentStatus] || STATUS_METADATA.PREPARING;
  const currentStep = statusMeta.stepperIndex;
  const isDelivered = data.currentStatus === 'DELIVERED';

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(data.trackingCode);
    setCopied(true);
    toast('Número de guía copiado', 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  const primaryItem = data.items[0];
  const extraItemsCount = Math.max(0, data.items.length - 1);

  const etaText = isDelivered
    ? `Entregado el ${formatShortDateEs(
        data.deliveredAt || data.events[0]?.occurredAt || data.createdAt,
        data.countryCode
      )}`
    : `${formatShortDateEs(data.estimatedMin, data.countryCode)} – ${formatShortDateEs(
        data.estimatedMax,
        data.countryCode
      )}`;

  return (
    <>
      <main className="flex-1 px-4 py-6 sm:py-8">
        <div className="max-w-2xl mx-auto space-y-3.5">
          <div className="bg-white border border-slate-200 rounded-lg shadow-[0_2px_8px_rgba(15,23,42,0.04)] divide-y divide-slate-200/90 overflow-hidden">
            {/* 1. Guide Header & Status */}
            <div className="px-5 py-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  <span>N.º de guía</span>
                  <span>·</span>
                  <span>{country.flag}</span>
                  <span className="font-mono text-slate-500">{country.code}</span>
                  <span>{country.nameEs}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <h1 className="font-mono text-lg sm:text-xl font-bold text-slate-900 tracking-wider">
                    {data.trackingCode}
                  </h1>
                  <button
                    onClick={handleCopyCode}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    title="Copiar número de guía"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={data.currentStatus} lang="es" size="md" />
                <span className="text-[11px] text-slate-500">
                  {data.shippingModel.nameEs}
                </span>
              </div>
            </div>

            {/* 2. Slim Segmented Progress Bar + Recalculated ETA + Next Attempt Notice */}
            <div className="px-5 py-3.5 bg-slate-50/50 space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    {isDelivered ? 'Estado final' : 'Entrega estimada'}
                  </span>
                  <span className="font-semibold text-slate-900 capitalize">{etaText}</span>
                </div>

                {!isDelivered &&
                  (data.contingencies?.partnerHandoffActive ||
                    data.contingencies?.absentRetryActive) && (
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Plazo actualizado:{' '}
                      {[
                        data.contingencies.partnerHandoffActive
                          ? '+24 h por conexión con transportadora asociada'
                          : null,
                        data.contingencies.absentRetryActive
                          ? '+5 días hábiles por protocolo de intentos de entrega'
                          : null
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
              </div>

              {!isDelivered &&
                (data.currentStatus === 'DELIVERY_ATTEMPT_FAILED' ||
                  Boolean(data.contingencies?.nextAttemptAt)) && (
                  <div className="rounded-md bg-amber-50/90 border border-amber-200 px-3 py-2 text-[11px] text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span>
                      <strong>Próximo intento en domicilio:</strong>{' '}
                      <span className="capitalize font-semibold">
                        {data.contingencies?.nextAttemptAt
                          ? formatFullDayEs(data.contingencies.nextAttemptAt, data.countryCode)
                          : 'Siguiente día hábil'}
                      </span>
                    </span>
                    <span className="text-amber-800">
                      En custodia: Agencia Local {data.recipient.city}
                    </span>
                  </div>
                )}

              <div>
                <div className="grid grid-cols-5 gap-1.5">
                  {PUBLIC_STEPPER_STEPS.map((step) => {
                    const done = currentStep >= step.index || isDelivered;
                    return (
                      <div
                        key={step.index}
                        className={`h-1.5 rounded-xs transition-colors ${
                          done
                            ? isDelivered
                              ? 'bg-emerald-600'
                              : statusMeta.isException && currentStep === step.index
                                ? 'bg-amber-500'
                                : 'bg-slate-900'
                            : 'bg-slate-200'
                        }`}
                      />
                    );
                  })}
                </div>
                <div className="grid grid-cols-5 gap-1 mt-1.5">
                  {PUBLIC_STEPPER_STEPS.map((step) => {
                    const active = currentStep === step.index || (isDelivered && step.index === 5);
                    return (
                      <span
                        key={step.index}
                        className={`text-[10px] leading-tight truncate ${
                          step.index === 5 ? 'text-right' : step.index > 1 ? 'text-center' : 'text-left'
                        } ${active ? 'font-semibold text-slate-900' : 'text-slate-400'}`}
                      >
                        {step.labelEs}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 3. Compact Two-Cell Strip: Destination + Small Product */}
            <div className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 sm:divide-x sm:divide-slate-200/80">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Destino
                </span>
                <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate">
                  {data.recipient.neighborhood}, {data.recipient.city} ({data.recipient.state})
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  Recibe: {data.recipient.maskedName} · {data.recipient.maskedAddress}
                </p>
              </div>

              <div className="min-w-0 sm:pl-4 flex items-center gap-2.5">
                {primaryItem?.imageUrl ? (
                  <img
                    src={primaryItem.imageUrl}
                    alt={primaryItem.nameEs}
                    className="w-9 h-9 rounded border border-slate-200 object-cover bg-slate-50 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="w-4 h-4" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    Contenido
                  </span>
                  {primaryItem ? (
                    <>
                      <p className="text-xs font-medium text-slate-900 truncate">
                        {primaryItem.quantity}× {primaryItem.nameEs}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {primaryItem.variantLabel || 'Unidad estándar'}
                        {extraItemsCount > 0 ? ` · +${extraItemsCount} ítem(s)` : ''}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-slate-600">Paquete registrado</p>
                  )}
                </div>
              </div>
            </div>

            {/* 4. Clean Carrier Activity Log */}
            <div className="px-5 py-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Historial de seguimiento
                </h2>
                <button
                  type="button"
                  onClick={() => openSection('glosario-faq')}
                  className="text-[11px] text-slate-500 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                >
                  ¿Qué significa cada estado?
                </button>
              </div>

              <div className="space-y-0">
                {data.events.map((ev, idx) => {
                  const isLatest = idx === 0;
                  const isLast = idx === data.events.length - 1;
                  const ts = formatCompactTimestampEs(ev.occurredAt, country.timezone);

                  return (
                    <div key={ev.id} className="flex items-stretch gap-3">
                      <div className="w-20 sm:w-24 shrink-0 py-2 text-right font-mono text-[11px] tabular-nums leading-tight">
                        <span className={isLatest ? 'font-semibold text-slate-800 block' : 'text-slate-500 block'}>
                          {ts.date}
                        </span>
                        <span className="text-slate-400 text-[10px]">{ts.time} hs</span>
                      </div>

                      <div className="relative flex flex-col items-center w-4 shrink-0">
                        <div
                          className={`w-px ${idx === 0 ? 'bg-transparent' : 'bg-slate-200'} h-3`}
                        />
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isLatest
                              ? isDelivered
                                ? 'bg-emerald-600 ring-3 ring-emerald-600/15'
                                : 'bg-slate-900 ring-3 ring-slate-900/15'
                              : 'bg-slate-300'
                          }`}
                        />
                        <div
                          className={`w-px flex-1 ${isLast ? 'bg-transparent' : 'bg-slate-200'}`}
                        />
                      </div>

                      <div className={`flex-1 min-w-0 py-1.5 ${!isLast ? 'border-b border-slate-100' : ''}`}>
                        <p
                          className={`text-xs sm:text-[13px] leading-snug ${
                            isLatest ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'
                          }`}
                        >
                          {ev.titleEs}
                        </p>
                        <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                          {ev.locationLabel}
                          {ev.descriptionEs ? ` — ${ev.descriptionEs}` : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Optional Alert Strip when Admin requests 2nd Security Refund Form */}
            {currentRefund?.status === 'SECURITY_FORM_REQUIRED' && (
              <div className="px-5 py-3 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Reembolso ({currentRefund.protocolCode}):</strong> Se requiere verificación adicional de seguridad.
                  </span>
                </div>
                <button
                  onClick={() => setRefundModalOpen(true)}
                  className="text-xs font-semibold text-amber-950 underline underline-offset-2 shrink-0 text-left cursor-pointer"
                >
                  Completar formulario →
                </button>
              </div>
            )}

            {/* 5. Privacy Governance, Delivery Protocol Link & Automated Refund Button (ZERO WhatsApp / ZERO Contact) */}
            <div className="px-5 py-3 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  Datos protegidos
                </span>
                <button
                  type="button"
                  onClick={() => openSection('protocolo-entregas')}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-950 underline underline-offset-2 cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  Protocolo de entrega
                </button>
              </div>

              <button
                type="button"
                onClick={() => setRefundModalOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  currentRefund?.status === 'SECURITY_FORM_REQUIRED'
                    ? 'bg-amber-600 border-amber-600 text-white hover:bg-amber-700'
                    : currentRefund?.status === 'APPROVED'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                      : currentRefund
                        ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {!currentRefund
                    ? 'Solicitar reembolso'
                    : currentRefund.status === 'SECURITY_FORM_REQUIRED'
                      ? 'Verificación de reembolso pendiente'
                      : currentRefund.status === 'APPROVED'
                        ? 'Reembolso aprobado (24–72 h)'
                        : 'Estado de reembolso (24–48 h)'}
                </span>
              </button>
            </div>
          </div>

          {/* Subtle Legal & Operational Trust Bar Beneath Tracking Card */}
          <div className="px-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Trazabilidad oficial certificada · Unidad {country.nameEs} ({country.code})
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openSection('terminos-condiciones')}
                className="hover:text-[#0F172A] underline-offset-2 hover:underline cursor-pointer"
              >
                Términos del servicio
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => openSection('politica-privacidad')}
                className="hover:text-[#0F172A] underline-offset-2 hover:underline cursor-pointer"
              >
                Privacidad de datos
              </button>
            </div>
          </div>
        </div>
      </main>

      <RefundBotModal
        open={refundModalOpen}
        onClose={() => setRefundModalOpen(false)}
        data={{ ...data, refund: currentRefund }}
        onRefundUpdated={(updated) => setCurrentRefund(updated)}
      />
    </>
  );
}

export function TrackingResultClient({ data }: { data: PublicTrackingData }) {
  return (
    <PublicCorporateShell
      brandName={data.portal.brandName || 'LogiRutas'}
      primaryColor={data.portal.primaryColor || '#0f172a'}
      logoUrl={data.portal.logoUrl}
      initialCountry={data.countryCode}
      showNewSearchLink={true}
    >
      <TrackingResultInner data={data} />
    </PublicCorporateShell>
  );
}
