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
import { CountryFlagSvg, GuideBarcodeSvg } from '@/components/ui/CountryFlagSvg';
import { useToast } from '@/components/ui/ToastProvider';
import { RefundBotModal } from '@/components/public/RefundBotModal';
import {
  PublicCorporateShell,
  usePublicCorporate
} from '@/components/public/PublicCorporateShell';

function formatCompactTimestampEs(
  iso: string,
  timezone: string
): { date: string; time: string } {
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
  const statusMeta =
    STATUS_METADATA[data.currentStatus] || STATUS_METADATA.PREPARING;
  const currentStep = statusMeta.stepperIndex;
  const isDelivered = data.currentStatus === 'DELIVERED';

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(data.trackingCode);
    setCopied(true);
    toast('Número de guía copiado al portapapeles', 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  const primaryItem = data.items[0];
  const extraItemsCount = Math.max(0, data.items.length - 1);

  const etaText = isDelivered
    ? formatShortDateEs(
        data.deliveredAt || data.events[0]?.occurredAt || data.createdAt,
        data.countryCode
      )
    : `${formatShortDateEs(data.estimatedMin, data.countryCode)} – ${formatShortDateEs(
        data.estimatedMax,
        data.countryCode
      )}`;

  return (
    <>
      <main className="flex-1 py-7 sm:py-9">
        <div className="max-w-[1080px] mx-auto px-5 sm:px-8 space-y-5">
          {/* TOP WAYBILL MANIFEST HEADER CARD */}
          <section className="bg-white border border-slate-200/95 rounded-md shadow-carrier overflow-hidden">
            {/* Manifest Row 1: Guide Number, Vector Barcode, Status & ETA */}
            <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex flex-wrap items-center gap-5 min-w-0">
                <div>
                  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    <CountryFlagSvg code={country.code} className="w-4 h-3" />
                    <span>Guía de Transporte</span>
                    <span>·</span>
                    <span className="text-slate-600">
                      Unidad {country.nameEs} ({country.code})
                    </span>
                  </div>

                  <div className="mt-1 flex items-center gap-2.5">
                    <h1 className="font-mono text-xl sm:text-2xl font-bold text-[#0C1726] tracking-wider tabular-nums">
                      {data.trackingCode}
                    </h1>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-600 hover:text-[#0C1726] transition-colors cursor-pointer"
                      title="Copiar número de guía"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Deterministic Waybill Barcode (Desktop) */}
                <div className="hidden sm:flex flex-col items-center pl-5 border-l border-slate-200/90">
                  <GuideBarcodeSvg
                    code={data.trackingCode}
                    className="h-7 w-36 opacity-85"
                  />
                  <span className="mt-1 font-mono text-[9px] tracking-[0.2em] text-slate-400">
                    *{data.trackingCode}*
                  </span>
                </div>
              </div>

              {/* Right Status + Delivery Window Summary */}
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-4 sm:gap-6 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    {isDelivered ? 'Fecha de entrega' : 'Ventana estimada'}
                  </span>
                  <span className="mt-0.5 block text-xs sm:text-sm font-bold text-[#0C1726] capitalize tabular-nums">
                    {etaText}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Servicio: {data.shippingModel.nameEs}
                  </span>
                </div>

                <div className="shrink-0">
                  <StatusBadge status={data.currentStatus} lang="es" size="md" />
                </div>
              </div>
            </div>

            {/* Manifest Row 2: Connected 5-Node Engineering Stepper */}
            <div className="px-5 sm:px-6 py-4 bg-slate-50/80 border-t border-slate-200/90 space-y-3">
              <div className="relative">
                {/* Background Connecting Rail */}
                <div
                  className="absolute top-2.5 left-[10%] right-[10%] h-[2px] bg-slate-200"
                  aria-hidden="true"
                />
                <div
                  className={`absolute top-2.5 left-[10%] h-[2px] transition-all duration-500 ${
                    isDelivered
                      ? 'bg-emerald-600'
                      : statusMeta.isException
                        ? 'bg-amber-500'
                        : 'bg-[#0C1726]'
                  }`}
                  style={{
                    width: `${Math.max(0, Math.min(4, (isDelivered ? 5 : currentStep) - 1)) * 20}%`
                  }}
                  aria-hidden="true"
                />

                <div className="relative grid grid-cols-5">
                  {PUBLIC_STEPPER_STEPS.map((step) => {
                    const done = currentStep >= step.index || isDelivered;
                    const isCurrent =
                      (currentStep === step.index && !isDelivered) ||
                      (isDelivered && step.index === 5);

                    return (
                      <div
                        key={step.index}
                        className="flex flex-col items-center text-center"
                      >
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold border-2 transition-colors ${
                            done
                              ? isDelivered
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : statusMeta.isException && isCurrent
                                  ? 'bg-amber-500 border-amber-500 text-white'
                                  : 'bg-[#0C1726] border-[#0C1726] text-white'
                              : 'bg-white border-slate-300 text-slate-400'
                          } ${isCurrent && !isDelivered ? 'ring-4 ring-slate-900/10' : ''}`}
                        >
                          {done ? '✓' : step.index}
                        </span>
                        <span
                          className={`mt-1.5 text-[11px] leading-tight ${
                            isCurrent
                              ? 'font-semibold text-[#0C1726]'
                              : done
                                ? 'font-medium text-slate-700'
                                : 'text-slate-400'
                          }`}
                        >
                          {step.labelEs}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Contingency / Reattempt Notices (Only when active) */}
              {!isDelivered &&
                (data.contingencies?.partnerHandoffActive ||
                  data.contingencies?.absentRetryActive) && (
                  <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
                    <strong className="font-semibold text-[#0C1726]">
                      Nota operativa de plazo:
                    </strong>{' '}
                    {[
                      data.contingencies.partnerHandoffActive
                        ? '+24 h por enlace con transportadora regional asociada'
                        : null,
                      data.contingencies.absentRetryActive
                        ? '+5 días hábiles por protocolo de hasta 3 intentos en domicilio'
                        : null
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    .
                  </p>
                )}

              {!isDelivered &&
                (data.currentStatus === 'DELIVERY_ATTEMPT_FAILED' ||
                  Boolean(data.contingencies?.nextAttemptAt)) && (
                  <div className="rounded border border-amber-300/90 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <span>
                      <strong>Próxima visita programada en domicilio:</strong>{' '}
                      <span className="capitalize font-semibold">
                        {data.contingencies?.nextAttemptAt
                          ? formatFullDayEs(
                              data.contingencies.nextAttemptAt,
                              data.countryCode
                            )
                          : 'Siguiente día hábil'}
                      </span>
                    </span>
                    <span className="text-[11px] font-medium text-amber-900">
                      Custodia actual: Agencia Local {data.recipient.city}
                    </span>
                  </div>
                )}

              {currentRefund?.status === 'SECURITY_FORM_REQUIRED' && (
                <div className="rounded border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      <strong>Protocolo {currentRefund.protocolCode}:</strong> Se requiere completar la validación complementaria de titularidad.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRefundModalOpen(true)}
                    className="font-semibold text-amber-950 underline underline-offset-2 shrink-0 text-left cursor-pointer"
                  >
                    Completar verificación →
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* LOWER 12-COLUMN POSTAL MANIFEST BODY */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT 7 COLUMNS: Chronological Activity Log (Zero Orphan Lines) */}
            <section className="lg:col-span-7 bg-white border border-slate-200/95 rounded-md shadow-carrier overflow-hidden">
              <div className="px-5 sm:px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0C1726]">
                  Historial Oficial de Movimientos
                </h2>
                <button
                  type="button"
                  onClick={() => openSection('glosario-faq')}
                  className="text-[11px] font-medium text-slate-500 hover:text-[#0C1726] underline-offset-2 hover:underline cursor-pointer"
                >
                  Glosario de estados
                </button>
              </div>

              <div className="p-5 sm:p-6">
                {data.events.map((ev, idx) => {
                  const isLatest = idx === 0;
                  const isLast = idx === data.events.length - 1;
                  const ts = formatCompactTimestampEs(
                    ev.occurredAt,
                    country.timezone
                  );

                  return (
                    <div key={ev.id} className="flex items-stretch gap-3.5">
                      {/* Tabular Date/Time Column */}
                      <div className="w-[74px] sm:w-[86px] shrink-0 pt-0.5 text-right font-mono tabular-nums">
                        <span
                          className={`block text-xs leading-tight capitalize ${
                            isLatest
                              ? 'font-bold text-[#0C1726]'
                              : 'font-medium text-slate-600'
                          }`}
                        >
                          {ts.date}
                        </span>
                        <span className="block text-[10px] text-slate-400 mt-0.5">
                          {ts.time} hs
                        </span>
                      </div>

                      {/* Continuous Vertical Rail + Precision Node */}
                      <div className="relative flex flex-col items-center w-4 shrink-0">
                        <span
                          className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 z-10 ${
                            isLatest
                              ? isDelivered
                                ? 'bg-emerald-600 ring-4 ring-emerald-600/15'
                                : 'bg-[#0C1726] ring-4 ring-slate-900/10'
                              : 'bg-white border-2 border-slate-300'
                          }`}
                        />
                        {!isLast && (
                          <div className="w-px flex-1 bg-slate-200 my-1" />
                        )}
                      </div>

                      {/* Event Description (Clean spacing, no double bottom borders) */}
                      <div className={`flex-1 min-w-0 ${!isLast ? 'pb-5' : 'pb-0.5'}`}>
                        <p
                          className={`text-xs sm:text-[13px] leading-snug ${
                            isLatest
                              ? 'font-bold text-[#0C1726]'
                              : 'font-semibold text-slate-800'
                          }`}
                        >
                          {ev.titleEs}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                          {ev.locationLabel}
                        </p>
                        {ev.descriptionEs && (
                          <p className="text-xs text-slate-600 leading-relaxed mt-1">
                            {ev.descriptionEs}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* RIGHT 5 COLUMNS: Technical Waybill Datasheet (Destination, Content & Governance) */}
            <aside className="lg:col-span-5 bg-white border border-slate-200/95 rounded-md shadow-carrier overflow-hidden divide-y divide-slate-200/90">
              {/* Block A: Destination Key-Value Table */}
              <div>
                <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0C1726]">
                    Ficha Técnica de Destino
                  </h2>
                  <span className="font-mono text-[10px] text-slate-400">
                    {country.tzShortLabelEs}
                  </span>
                </div>

                <dl className="px-5 py-3.5 divide-y divide-slate-100 text-xs">
                  <div className="py-2 flex items-start justify-between gap-3">
                    <dt className="text-slate-500 shrink-0">Destinatario</dt>
                    <dd className="font-semibold text-[#0C1726] text-right">
                      {data.recipient.maskedName}
                    </dd>
                  </div>
                  <div className="py-2 flex items-start justify-between gap-3">
                    <dt className="text-slate-500 shrink-0">Domicilio</dt>
                    <dd className="font-medium text-slate-800 text-right">
                      {data.recipient.maskedAddress}
                    </dd>
                  </div>
                  <div className="py-2 flex items-start justify-between gap-3">
                    <dt className="text-slate-500 shrink-0">
                      {country.labelsEs.neighborhood}
                    </dt>
                    <dd className="font-medium text-slate-800 text-right">
                      {data.recipient.neighborhood}
                    </dd>
                  </div>
                  <div className="py-2 flex items-start justify-between gap-3">
                    <dt className="text-slate-500 shrink-0">
                      {country.labelsEs.city} / {country.labelsEs.state}
                    </dt>
                    <dd className="font-semibold text-[#0C1726] text-right">
                      {data.recipient.city}, {data.recipient.state}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Block B: Declared Content */}
              <div className="p-5 space-y-2.5">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Contenido Declarado en Orden
                </span>

                <div className="flex items-center gap-3 pt-0.5">
                  {primaryItem?.imageUrl ? (
                    <img
                      src={primaryItem.imageUrl}
                      alt={primaryItem.nameEs}
                      className="w-11 h-11 rounded border border-slate-200 object-cover bg-slate-50 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                      <Package className="w-4 h-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    {primaryItem ? (
                      <>
                        <p className="text-xs font-semibold text-[#0C1726] leading-snug line-clamp-2">
                          {primaryItem.quantity}× {primaryItem.nameEs}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {primaryItem.variantLabel || 'Especificación estándar'}
                          {extraItemsCount > 0
                            ? ` · +${extraItemsCount} artículo(s)`
                            : ''}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs font-medium text-slate-700">
                        Encomienda comercial registrada
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Block C: Governance, Privacy & Automated Refund Protocol (Zero WhatsApp/Email) */}
              <div className="p-5 bg-slate-50/60 space-y-3.5">
                <div className="flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[#0C1726] shrink-0 mt-0.5" />
                  <span>
                    Los datos personales del destinatario se exhiben parcialmente anonimizados por normativa de seguridad postal y privacidad.
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openSection('protocolo-entregas')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0C1726] underline-offset-2 hover:underline cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Normativa de entrega</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRefundModalOpen(true)}
                    className={`inline-flex items-center gap-1.5 rounded border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      currentRefund?.status === 'SECURITY_FORM_REQUIRED'
                        ? 'bg-amber-600 border-amber-600 text-white hover:bg-amber-700'
                        : currentRefund?.status === 'APPROVED'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-white border-slate-300 text-[#0C1726] hover:bg-[#0C1726] hover:text-white hover:border-[#0C1726]'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {!currentRefund
                        ? 'Solicitar reembolso'
                        : currentRefund.status === 'SECURITY_FORM_REQUIRED'
                          ? 'Verificación pendiente'
                          : currentRefund.status === 'APPROVED'
                            ? 'Reembolso aprobado (24–72 h)'
                            : 'Protocolo en análisis (24–48 h)'}
                    </span>
                  </button>
                </div>
              </div>
            </aside>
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
      primaryColor={data.portal.primaryColor || '#0C1726'}
      logoUrl={data.portal.logoUrl}
      initialCountry={data.countryCode}
      showNewSearchLink={true}
    >
      <TrackingResultInner data={data} />
    </PublicCorporateShell>
  );
}
