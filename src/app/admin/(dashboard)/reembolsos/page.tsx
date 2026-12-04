'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ShieldAlert,
  Copy,
  RefreshCw,
  ExternalLink,
  Package,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { RefundStatus, Shipment } from '@/lib/types';
import { COUNTRIES } from '@/lib/constants/countries';
import { COUNTRY_REFUND_CONFIGS, getFieldLabelPt } from '@/lib/constants/refund-forms';
import { formatDateTimePt } from '@/lib/utils/dates';
import { useToast } from '@/components/ui/ToastProvider';
import { useAdminStore } from '@/components/admin/AdminStoreContext';

const SECURITY_REASON_PRESETS_ES = [
  {
    labelPt: 'Divergência de titularidade bancária',
    textEs:
      'Detectamos una divergencia en la validación de titularidad bancaria. Por seguridad, complete este segundo formulario confirmando su documento oficial y cuenta receptora.'
  },
  {
    labelPt: 'Confirmação de comprovante / pagamento',
    textEs:
      'Para garantizar que el reembolso sea 100% seguro, requerimos confirmar el número de referencia de pago y validar nuevamente su identificación oficial.'
  },
  {
    labelPt: 'Dados bancários incompletos para transferência',
    textEs:
      'La entidad financiera informó datos incompletos para concretar el abono. Por favor verifique dígito por dígito su clave bancaria en el formulario de seguridad.'
  }
];

function RefundStatusPill({ status }: { status: RefundStatus }) {
  switch (status) {
    case 'PENDING_REVIEW':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-800">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
          1º Formulário em análise
        </span>
      );
    case 'PENDING_SECURITY_REVIEW':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800">
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
          2º Form. Segurança recebido
        </span>
      );
    case 'SECURITY_FORM_REQUIRED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
          Aguardando 2º Formulário
        </span>
      );
    case 'APPROVED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
          Reembolso aprovado / enviado
        </span>
      );
  }
}

export default function AdminReembolsosPage() {
  const { toast } = useToast();
  const { selectedStoreId, loadingStores, syncVersion } = useAdminStore();
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    pendingCount: 0,
    securityWaitingCount: 0,
    approvedCount: 0
  });
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<'ALL' | 'PENDING' | 'SECURITY' | 'APPROVED'>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Per-card custom notes (Spanish message sent to customer on approve or reject/security request)
  const [noteByShipment, setNoteByShipment] = useState<Record<string, string>>({});

  const loadRefunds = useCallback(async () => {
    if (loadingStores) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedStoreId && selectedStoreId !== 'ALL') {
        params.set('shopifyStoreId', selectedStoreId);
      }
      const res = await fetch(`/api/admin/refunds?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        const list: Shipment[] = data.shipments || [];
        setShipments(list);
        setCounts(data.counts);
        if (list[0] && !expandedId) {
          setExpandedId(list[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [expandedId, loadingStores, selectedStoreId]);

  useEffect(() => {
    loadRefunds();
  }, [loadRefunds, syncVersion]);

  const handleDecision = async (
    shipmentId: string,
    action: 'APPROVE' | 'REQUEST_SECURITY_FORM'
  ) => {
    setBusyId(shipmentId);
    try {
      const customNote = noteByShipment[shipmentId]?.trim() || undefined;
      const res = await fetch(`/api/admin/shipments/${shipmentId}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          noteEs: customNote
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao salvar decisão.', 'error');
      } else {
        toast(
          action === 'APPROVE'
            ? 'Reembolso aprovado e confirmado para o cliente!'
            : 'Não aprovado: 2º Formulário de Segurança exigido ao cliente!',
          action === 'APPROVE' ? 'success' : 'info'
        );
        loadRefunds();
      }
    } finally {
      setBusyId(null);
    }
  };

  const filtered = shipments.filter((s) => {
    const st = s.refundData?.status;
    if (!st) return false;
    if (filterTab === 'PENDING')
      return st === 'PENDING_REVIEW' || st === 'PENDING_SECURITY_REVIEW';
    if (filterTab === 'SECURITY') return st === 'SECURITY_FORM_REQUIRED';
    if (filterTab === 'APPROVED') return st === 'APPROVED';
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Solicitações de Reembolso
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Analise os formulários documentais por país (AR, CL, CO, MX), aprove o estorno ou exija um segundo formulário de verificação de segurança.
          </p>
        </div>

        <button
          onClick={loadRefunds}
          className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-3 text-xs font-medium text-slate-700 w-fit cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
          Atualizar fila
        </button>
      </div>

      {/* Unified KPI Bar */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
        <button
          onClick={() => setFilterTab('ALL')}
          className={`px-4 py-3 text-left transition-colors cursor-pointer ${
            filterTab === 'ALL' ? 'bg-slate-50' : 'hover:bg-slate-50/50'
          }`}
        >
          <span className="text-[11px] font-medium text-slate-500 block">Total de protocolos</span>
          <span className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5 block">
            {counts.total}
          </span>
        </button>

        <button
          onClick={() => setFilterTab('PENDING')}
          className={`px-4 py-3 text-left transition-colors cursor-pointer ${
            filterTab === 'PENDING' ? 'bg-slate-50' : 'hover:bg-slate-50/50'
          }`}
        >
          <span className="text-[11px] font-medium text-slate-500 block">
            Aguardando sua análise
          </span>
          <span className="text-xl font-semibold text-blue-700 tabular-nums mt-0.5 block">
            {counts.pendingCount}
          </span>
        </button>

        <button
          onClick={() => setFilterTab('SECURITY')}
          className={`px-4 py-3 text-left transition-colors cursor-pointer ${
            filterTab === 'SECURITY' ? 'bg-slate-50' : 'hover:bg-slate-50/50'
          }`}
        >
          <span className="text-[11px] font-medium text-slate-500 block">
            2º Formulário solicitado
          </span>
          <span className="text-xl font-semibold text-amber-700 tabular-nums mt-0.5 block">
            {counts.securityWaitingCount}
          </span>
        </button>

        <button
          onClick={() => setFilterTab('APPROVED')}
          className={`px-4 py-3 text-left transition-colors cursor-pointer ${
            filterTab === 'APPROVED' ? 'bg-slate-50' : 'hover:bg-slate-50/50'
          }`}
        >
          <span className="text-[11px] font-medium text-slate-500 block">
            Reembolsos aprovados
          </span>
          <span className="text-xl font-semibold text-emerald-700 tabular-nums mt-0.5 block">
            {counts.approvedCount}
          </span>
        </button>
      </div>

      {/* Refund Dossiers List */}
      <div className="space-y-3">
        {!loading && filtered.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-lg py-12 px-4 text-center text-xs text-slate-400">
            Nenhuma solicitação de reembolso encontrada nesta categoria. Quando um cliente preencher o bot na página pública de rastreio, o formulário completo aparecerá aqui.
          </div>
        )}

        {filtered.map((s) => {
          const rf = s.refundData!;
          const country = COUNTRIES[s.countryCode] || COUNTRIES.MX;
          const cfg = COUNTRY_REFUND_CONFIGS[s.countryCode] || COUNTRY_REFUND_CONFIGS.MX;
          const isOpen = expandedId === s.id;
          const firstItem = s.items?.[0];

          return (
            <div
              key={s.id}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              {/* Summary Row */}
              <div
                onClick={() => setExpandedId(isOpen ? null : s.id)}
                className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {firstItem?.productImageSnapshot ? (
                    <img
                      src={firstItem.productImageSnapshot}
                      alt={firstItem.productNameEsSnapshot}
                      className="w-10 h-10 rounded border border-slate-200 object-cover bg-slate-50 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                      <Package className="w-4 h-4" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                        {s.countryCode}
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {s.trackingCode}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        ({rf.protocolCode})
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5">
                      <strong>{s.customerName}</strong> ·{' '}
                      {firstItem ? `${firstItem.quantity}× ${firstItem.productNameEsSnapshot}` : 'Pedido'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right hidden sm:block">
                    <RefundStatusPill status={rf.status} />
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Atualizado em {formatDateTimePt(rf.updatedAt)}
                    </span>
                  </div>
                  <div className="sm:hidden">
                    <RefundStatusPill status={rf.status} />
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </div>

              {/* Expanded Full Form Data & Decision Panel */}
              {isOpen && (
                <div className="border-t border-slate-200 p-4 sm:p-5 bg-slate-50/40 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      País do formulário: <strong className="text-slate-900">{country.namePt}</strong> ({cfg.documentSummaryPt})
                    </span>
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/admin/rastreios/${s.id}`}
                        className="font-medium text-slate-700 hover:text-slate-900 underline"
                      >
                        Abrir ficha do pedido
                      </Link>
                      <Link
                        href={`/track/${s.trackingCode}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 underline"
                      >
                        Página do cliente <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>

                  {/* Primary Form Fields */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      1º Formulário Enviado pelo Cliente ({country.namePt})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {Object.entries(rf.primaryForm || {}).map(([key, val]) => {
                        if (!val) return null;
                        const labelPt = getFieldLabelPt(s.countryCode, key);
                        const isFull = key === 'reasonDetails' || key === 'fullAddress';
                        return (
                          <div
                            key={key}
                            className={`rounded-md bg-slate-50 border border-slate-200/80 p-2.5 ${
                              isFull ? 'sm:col-span-2 lg:col-span-3' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                {labelPt}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  await navigator.clipboard.writeText(val);
                                  toast(`${labelPt} copiado.`, 'info');
                                }}
                                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                title="Copiar dado"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                            <p className="mt-1 text-xs font-medium text-slate-900 break-words">
                              {val}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Secondary Security Form Fields (if submitted!) */}
                  {rf.securityForm && Object.keys(rf.securityForm).length > 0 && (
                    <div className="bg-indigo-50/40 border border-indigo-200 rounded-lg p-4 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-900">
                        2º Formulário Complementar de Segurança (Enviado pelo Cliente)
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {Object.entries(rf.securityForm).map(([key, val]) => {
                          if (!val) return null;
                          const labelPt = getFieldLabelPt(s.countryCode, key);
                          return (
                            <div
                              key={key}
                              className={`rounded-md bg-white border border-indigo-200/70 p-2.5 ${
                                key === 'securityClarification' ? 'sm:col-span-2' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-500">
                                  {labelPt}
                                </span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await navigator.clipboard.writeText(val);
                                    toast(`${labelPt} copiado.`, 'info');
                                  }}
                                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                              <p className="mt-1 text-xs font-medium text-slate-900 break-words">
                                {val}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Admin Decision & Security Re-request Controls */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-900">
                        Decisão de Reembolso (Mensagem exibida ao cliente no bot em Espanhol)
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {SECURITY_REASON_PRESETS_ES.map((preset) => (
                          <button
                            type="button"
                            key={preset.labelPt}
                            onClick={() =>
                              setNoteByShipment((prev) => ({
                                ...prev,
                                [s.id]: preset.textEs
                              }))
                            }
                            className="text-[11px] rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-0.5 text-slate-600 cursor-pointer"
                          >
                            Preset: {preset.labelPt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={noteByShipment[s.id] ?? rf.adminNoteEs ?? ''}
                      onChange={(e) =>
                        setNoteByShipment((prev) => ({ ...prev, [s.id]: e.target.value }))
                      }
                      placeholder="Opcional: observação em espanhol para o cliente (ex: motivo para exigir o 2º formulário de segurança, ou número do comprovante ao aprovar)..."
                      className="w-full rounded-md border border-slate-300 p-2.5 text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                    />

                    <div className="flex flex-wrap items-center justify-end gap-2.5">
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => handleDecision(s.id, 'REQUEST_SECURITY_FORM')}
                        className="h-9 inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold px-3.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ShieldAlert className="w-4 h-4 text-amber-700" />
                        <span>Não Aprovar — Solicitar Novo Formulário de Segurança</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => handleDecision(s.id, 'APPROVE')}
                        className="h-9 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span>Aprovar e Confirmar Envio do Reembolso</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
