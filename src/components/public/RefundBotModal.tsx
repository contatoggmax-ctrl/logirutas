'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Package,
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ArrowRight
} from 'lucide-react';
import { PublicTrackingData, RefundStatus } from '@/lib/types';
import { COUNTRIES } from '@/lib/constants/countries';
import { COUNTRY_REFUND_CONFIGS, RefundFormField } from '@/lib/constants/refund-forms';
import { CountryFlagSvg } from '@/components/ui/CountryFlagSvg';

type BotStage =
  | 'TYPING_INTRO'
  | 'CONFIRM_ORDER'
  | 'PRIMARY_FORM'
  | 'SECURITY_FORM'
  | 'ANALYZING'
  | 'STATUS_VIEW';

interface LocalRefundSummary {
  protocolCode: string;
  status: RefundStatus;
  requestedAt: string;
  updatedAt: string;
  adminNoteEs?: string | null;
  approvedNoteEs?: string | null;
}

export function RefundBotModal({
  open,
  onClose,
  data,
  onRefundUpdated
}: {
  open: boolean;
  onClose: () => void;
  data: PublicTrackingData;
  onRefundUpdated: (refund: LocalRefundSummary) => void;
}) {
  const country = COUNTRIES[data.countryCode] || COUNTRIES.MX;
  const refundConfig = COUNTRY_REFUND_CONFIGS[data.countryCode] || COUNTRY_REFUND_CONFIGS.MX;
  const primaryItem = data.items[0];

  const [localRefund, setLocalRefund] = useState<LocalRefundSummary | null>(data.refund || null);
  const [stage, setStage] = useState<BotStage>('TYPING_INTRO');
  const [analyzingStep, setAnalyzingStep] = useState(0);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocalRefund(data.refund || null);
  }, [data.refund]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setAcceptedTerms(false);

    if (localRefund) {
      if (localRefund.status === 'SECURITY_FORM_REQUIRED') {
        setStage('SECURITY_FORM');
      } else {
        setStage('STATUS_VIEW');
      }
      return;
    }

    setStage('TYPING_INTRO');
    const timer = setTimeout(() => {
      setStage('CONFIRM_ORDER');
    }, 650);
    return () => clearTimeout(timer);
  }, [open, localRefund]);

  if (!open) return null;

  const handleFieldChange = (key: string, val: string) => {
    setFormValues((prev) => ({ ...prev, [key]: val }));
  };

  const handleConfirmStartForm = () => {
    // Initialize select defaults
    const defaults: Record<string, string> = {};
    for (const sec of refundConfig.sections) {
      for (const f of sec.fields) {
        if (f.type === 'select' && f.optionsEs?.[0]) {
          defaults[f.key] = f.optionsEs[0];
        }
      }
    }
    setFormValues(defaults);
    setStage('PRIMARY_FORM');
  };

  const submitRefundPayload = async (formType: 'PRIMARY' | 'SECURITY') => {
    setErrorMsg(null);
    if (!acceptedTerms) {
      setErrorMsg('Debe confirmar la declaración de veracidad y titularidad para continuar.');
      return;
    }

    // Show "Analizando formulario..." screen with progressive verification steps
    setStage('ANALYZING');
    setAnalyzingStep(1);

    const t1 = setTimeout(() => setAnalyzingStep(2), 850);
    const t2 = setTimeout(() => setAnalyzingStep(3), 1700);

    try {
      const [res] = await Promise.all([
        fetch(`/api/track/${encodeURIComponent(data.trackingCode)}/refund`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            formType,
            values: formValues
          })
        }),
        new Promise((resolve) => setTimeout(resolve, 2500))
      ]);

      clearTimeout(t1);
      clearTimeout(t2);

      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || 'No fue posible enviar el formulario.');
        setStage(formType === 'SECURITY' ? 'SECURITY_FORM' : 'PRIMARY_FORM');
        return;
      }

      setLocalRefund(json.refund);
      onRefundUpdated(json.refund);
      setStage('STATUS_VIEW');
    } catch {
      clearTimeout(t1);
      clearTimeout(t2);
      setErrorMsg('Error de conexión al enviar el formulario. Intente nuevamente.');
      setStage(formType === 'SECURITY' ? 'SECURITY_FORM' : 'PRIMARY_FORM');
    }
  };

  const renderFieldInput = (field: RefundFormField) => {
    const val = formValues[field.key] || '';
    const commonClass = `w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 ${
      field.mono ? 'font-mono uppercase' : ''
    }`;

    if (field.type === 'select') {
      return (
        <select
          value={val || field.optionsEs?.[0] || ''}
          onChange={(e) => handleFieldChange(field.key, e.target.value)}
          required={field.required}
          className={commonClass}
        >
          {(field.optionsEs || []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    if (field.type === 'textarea') {
      return (
        <textarea
          rows={3}
          value={val}
          onChange={(e) => handleFieldChange(field.key, e.target.value)}
          placeholder={field.placeholderEs}
          required={field.required}
          minLength={15}
          className="w-full rounded-md border border-slate-300 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
        />
      );
    }

    return (
      <input
        type={field.type}
        value={val}
        onChange={(e) =>
          handleFieldChange(field.key, field.mono ? e.target.value.toUpperCase() : e.target.value)
        }
        placeholder={field.placeholderEs}
        required={field.required}
        className={commonClass}
      />
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Protocolo Oficial de Garantías y Reembolsos"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0C1726]/60 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl bg-white sm:rounded-md rounded-t-lg border border-slate-200 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Corporate Audit Header */}
        <div className="px-5 py-3.5 bg-[#0C1726] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-semibold leading-tight">
                Protocolo Oficial de Garantías y Reembolsos
              </h3>
              <p className="text-[11px] text-slate-300 leading-tight flex items-center gap-1.5 mt-0.5">
                <CountryFlagSvg code={country.code} className="w-3.5 h-2.5" />
                <span>
                  {data.portal.brandName} · Unidad {country.nameEs} ({country.code})
                </span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Cerrar protocolo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Chat & Form Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#F6F7F9] space-y-4">
          {/* STAGE: TYPING INTRO */}
          {stage === 'TYPING_INTRO' && (
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 w-fit flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-700" />
              <span>Conectando con el sistema de reembolsos...</span>
            </div>
          )}

          {/* STAGE: CONFIRM ORDER */}
          {stage === 'CONFIRM_ORDER' && (
            <div className="space-y-3">
              <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
                <p className="text-xs sm:text-[13px] text-slate-800 leading-relaxed">
                  Hola. Soy el asistente automatizado de gestión de garantías y devoluciones.
                </p>
                <p className="text-xs sm:text-[13px] font-medium text-slate-900 leading-relaxed">
                  ¿Desea solicitar el reembolso del pedido correspondiente a la guía{' '}
                  <span className="font-mono font-bold">{data.trackingCode}</span>?
                </p>

                {/* Embedded Order + Product Card inside Bot Message */}
                <div className="rounded-md bg-slate-50 border border-slate-200 p-3 flex items-center gap-3">
                  {primaryItem?.imageUrl ? (
                    <img
                      src={primaryItem.imageUrl}
                      alt={primaryItem.nameEs}
                      className="w-14 h-14 rounded border border-slate-200 object-cover bg-white shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
                      <Package className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <span className="inline-block font-mono text-[10px] font-semibold bg-slate-200/80 text-slate-700 px-1.5 py-0.5 rounded">
                      GUÍA {data.trackingCode}
                    </span>
                    <p className="text-xs font-semibold text-slate-900 line-clamp-2">
                      {primaryItem
                        ? `${primaryItem.quantity}× ${primaryItem.nameEs}`
                        : 'Pedido registrado'}
                    </p>
                    {primaryItem?.variantLabel && (
                      <p className="text-[11px] text-slate-500">{primaryItem.variantLabel}</p>
                    )}
                    <p className="text-[11px] text-slate-500">
                      Destino: {data.recipient.city}, {country.nameEs}
                    </p>
                  </div>
                </div>
              </div>

              {/* Quick Reply Buttons */}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  onClick={handleConfirmStartForm}
                  className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 transition-colors cursor-pointer"
                >
                  <span>Sí, solicitar reembolso de este pedido</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={onClose}
                  className="h-10 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium px-4 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* STAGE: PRIMARY COUNTRY-SPECIFIC FORM */}
          {stage === 'PRIMARY_FORM' && (
            <div className="space-y-4">
              {/* Customer Reply Bubble */}
              <div className="flex justify-end">
                <div className="bg-slate-900 text-white rounded-lg px-3.5 py-2 text-xs max-w-[85%]">
                  Sí, deseo solicitar el reembolso del pedido {data.trackingCode}.
                </div>
              </div>

              {/* Bot Instruction Bubble */}
              <div className="bg-white border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 leading-relaxed space-y-1">
                <p className="font-semibold text-slate-900">
                  Formulario Oficial de Solicitud de Reembolso — {country.nameEs}
                </p>
                <p>
                  Complete cuidadosamente todos los datos requeridos según la normativa de{' '}
                  <strong>{country.nameEs}</strong>. La cuenta bancaria informada debe pertenecer al mismo titular del documento oficial.
                </p>
              </div>

              {/* Extensive Country-Specific Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitRefundPayload('PRIMARY');
                }}
                className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-5"
              >
                {refundConfig.sections.map((section) => (
                  <div key={section.titleEs} className="space-y-3 pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
                    <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                      {section.titleEs}
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {section.fields.map((field) => (
                        <div
                          key={field.key}
                          className={`flex flex-col justify-end ${
                            field.halfWidth ? 'sm:col-span-1' : 'sm:col-span-2'
                          }`}
                        >
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            {field.labelEs} {field.required && <span className="text-rose-600">*</span>}
                          </label>
                          {renderFieldInput(field)}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                <label className="flex items-start gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span className="text-[11px] text-slate-600 leading-relaxed">
                    Declaro bajo gravedad de juramento que soy el titular de la compra con guía{' '}
                    <strong className="font-mono text-slate-900">{data.trackingCode}</strong> y que los documentos e información bancaria de {country.nameEs} proporcionados son verídicos.
                  </span>
                </label>

                {errorMsg && (
                  <div className="rounded-md bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                    {errorMsg}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-9 rounded-md border border-slate-300 px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="h-9 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 cursor-pointer"
                  >
                    <span>Enviar formulario de reembolso</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STAGE: SECOND SECURITY VERIFICATION FORM (WHEN NOT APPROVED BY ADMIN) */}
          {stage === 'SECURITY_FORM' && localRefund && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Verificación Adicional de Seguridad Requerida ({localRefund.protocolCode})</span>
                </div>
                <p className="text-xs text-amber-900/90 leading-relaxed">
                  {localRefund.adminNoteEs ||
                    'Su solicitud inicial no pudo ser aprobada automáticamente. Por seguridad bancaria, complete este segundo formulario de validación de titularidad para liberar su reembolso de forma segura.'}
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitRefundPayload('SECURITY');
                }}
                className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <ShieldCheck className="w-4 h-4 text-slate-900" />
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Formulario de Seguridad Antifraude — {country.nameEs}
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {refundConfig.securityFields.map((field) => (
                    <div
                      key={field.key}
                      className={`flex flex-col justify-end ${
                        field.halfWidth ? 'sm:col-span-1' : 'sm:col-span-2'
                      }`}
                    >
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {field.labelEs} <span className="text-rose-600">*</span>
                      </label>
                      {renderFieldInput(field)}
                    </div>
                  ))}
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span className="text-[11px] text-slate-600 leading-relaxed">
                    Confirmo que estos datos de verificación coinciden exactamente con el titular bancario para garantizar una transferencia segura.
                  </span>
                </label>

                {errorMsg && (
                  <div className="rounded-md bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                    {errorMsg}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-9 rounded-md border border-slate-300 px-3.5 text-xs font-medium text-slate-600"
                  >
                    Cerrar
                  </button>
                  <button
                    type="submit"
                    className="h-9 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 cursor-pointer"
                  >
                    <span>Enviar verificación de seguridad</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STAGE: ANALYZING FORM ("Analisando formulário...") */}
          {stage === 'ANALYZING' && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 text-center space-y-5">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-900 flex items-center justify-center mx-auto">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>

              <div className="space-y-1">
                <h4 className="text-base font-semibold text-slate-900">
                  Analizando formulario...
                </h4>
                <p className="text-xs text-slate-500">
                  Por favor no cierre esta ventana mientras validamos su documentación de {country.nameEs}.
                </p>
              </div>

              <div className="max-w-xs mx-auto text-left space-y-2 text-xs pt-2">
                <div className="flex items-center gap-2 text-slate-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Guía {data.trackingCode} vinculada</span>
                </div>
                <div
                  className={`flex items-center gap-2 ${
                    analyzingStep >= 2 ? 'text-slate-800' : 'text-slate-400'
                  }`}
                >
                  {analyzingStep >= 2 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  )}
                  <span>Validando identificación y datos bancarios ({country.code})</span>
                </div>
                <div
                  className={`flex items-center gap-2 ${
                    analyzingStep >= 3 ? 'text-slate-800' : 'text-slate-400'
                  }`}
                >
                  {analyzingStep >= 3 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  )}
                  <span>Generando protocolo de reembolso</span>
                </div>
              </div>
            </div>
          )}

          {/* STAGE: STATUS VIEW (24-48H UNDER REVIEW OR APPROVED) */}
          {stage === 'STATUS_VIEW' && localRefund && (
            <div className="space-y-3">
              {localRefund.status === 'APPROVED' ? (
                <div className="bg-white border border-emerald-200 rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-emerald-100 pb-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Reembolso Aprobado
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-600">
                      {localRefund.protocolCode}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                    <p className="text-slate-900 font-medium">
                      {localRefund.approvedNoteEs ||
                        'Su solicitud de reembolso ha sido aprobada con éxito.'}
                    </p>
                    <p>
                      La orden de devolución ya fue emitida al sistema bancario. Por favor{' '}
                      <strong className="text-slate-900">
                        aguarde entre 24 a 72 horas
                      </strong>{' '}
                      para que el reembolso se acredite en su cuenta.
                    </p>
                  </div>

                  <div className="rounded-md bg-emerald-50/60 border border-emerald-200/80 p-3 flex items-center justify-between text-[11px] text-emerald-950">
                    <span>Plazo para acreditación en cuenta</span>
                    <strong className="font-semibold">24 a 72 horas</strong>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-slate-700" />
                      <span className="text-xs font-semibold text-slate-900">
                        {localRefund.status === 'PENDING_SECURITY_REVIEW'
                          ? 'Verificación de seguridad enviada'
                          : 'Formulario recibido — En medidas de reembolso'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                      {localRefund.protocolCode}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                    <p className="text-slate-900 font-medium">
                      Su formulario ya fue enviado correctamente y el pedido con guía{' '}
                      <span className="font-mono font-semibold">{data.trackingCode}</span> ya ingresó en las medidas administrativas de reembolso.
                    </p>
                    <p>
                      Nuestro departamento financiero y de auditoría analizará la documentación proporcionada. Por favor{' '}
                      <strong className="text-slate-900">aguarde un plazo de 24 a 48 horas hábiles</strong> para la actualización del estado en esta misma página.
                    </p>
                  </div>

                  <div className="rounded-md bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Plazo estimado de respuesta</span>
                    <strong className="text-slate-900">24 a 48 horas hábiles</strong>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  onClick={onClose}
                  className="h-9 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-4 cursor-pointer"
                >
                  Entendido, volver al seguimiento
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
