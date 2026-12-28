'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  Search,
  Copy,
  MessageSquare,
  ChevronRight,
  ExternalLink,
  Send,
  RefreshCw,
  Package,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Sparkles
} from 'lucide-react';
import { PortalSettings, Shipment, ShippingModel } from '@/lib/types';
import { COUNTRY_LIST } from '@/lib/constants/countries';
import { ALL_STATUSES, STATUS_METADATA } from '@/lib/constants/statuses';
import { renderCustomerMessageEs } from '@/lib/utils/privacy';
import { formatDateTimePt } from '@/lib/utils/dates';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAdminStore } from '@/components/admin/AdminStoreContext';
import { StoreBulkPresetPanel } from '@/components/admin/StoreBulkPresetPanel';
import { AppmaxCsvExportModal } from '@/components/admin/AppmaxCsvExportModal';
import { SmartBulkImportModal } from '@/components/admin/SmartBulkImportModal';

interface Metrics {
  totalActive: number;
  preparing: number;
  inTransit: number;
  outForDelivery: number;
  delivered: number;
  exceptions: number;
  pendingShopifyApproval: number;
  syncErrorCount?: number;
}

export default function AdminDashboardPage() {
  const { toast } = useToast();
  const { selectedStoreId, selectedStore, loadingStores, syncVersion, refreshStores } = useAdminStore();

  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [metrics, setMetrics] = useState<Metrics>({
    totalActive: 0,
    preparing: 0,
    inTransit: 0,
    outForDelivery: 0,
    delivered: 0,
    exceptions: 0,
    pendingShopifyApproval: 0,
    syncErrorCount: 0
  });
  const [settings, setSettings] = useState<PortalSettings | null>(null);
  const [shippingModels, setShippingModels] = useState<ShippingModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [showAppmaxExport, setShowAppmaxExport] = useState(false);
  const [showSmartImport, setShowSmartImport] = useState(false);

  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [shippingModelId, setShippingModelId] = useState('ALL');
  const [shopifySyncStatus, setShopifySyncStatus] = useState('ALL');

  // Clear selection whenever user switches Shopify store tab
  useEffect(() => {
    setSelectedIds([]);
  }, [selectedStoreId]);

  const fetchDashboard = useCallback(async () => {
    if (loadingStores) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (country !== 'ALL') params.set('country', country);
      if (status !== 'ALL') params.set('status', status);
      if (shippingModelId !== 'ALL') params.set('shippingModelId', shippingModelId);
      if (shopifySyncStatus !== 'ALL') params.set('shopifySyncStatus', shopifySyncStatus);
      if (selectedStoreId && selectedStoreId !== 'ALL') {
        params.set('shopifyStoreId', selectedStoreId);
      }

      const [shipRes, smRes] = await Promise.all([
        fetch(`/api/admin/shipments?${params.toString()}`),
        fetch('/api/admin/shipping-models')
      ]);
      const shipData = await shipRes.json();
      const smData = await smRes.json();
      if (shipRes.ok) {
        setShipments(shipData.shipments || []);
        setMetrics(shipData.metrics);
        setSettings(shipData.settings);
      }
      if (smRes.ok) {
        setShippingModels(smData.models || []);
      }
    } catch {
      toast('Erro ao carregar guias.', 'error');
    } finally {
      setLoading(false);
    }
  }, [
    loadingStores,
    search,
    country,
    status,
    shippingModelId,
    shopifySyncStatus,
    selectedStoreId,
    toast
  ]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard, syncVersion]);

  const getPublicLink = (code: string) => {
    const cfg = settings?.publicBaseUrl?.trim() || '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const base =
      cfg === 'https://logirutas.com' && origin.includes('.vercel.app')
        ? origin
        : cfg || origin;
    return `${base.replace(/\/$/, '')}/track/${code}`;
  };

  const handleCopyLink = async (code: string) => {
    await navigator.clipboard.writeText(getPublicLink(code));
    toast(`Link da guia ${code} copiado.`, 'info');
  };

  const handleCopySpanishMessage = async (s: Shipment) => {
    if (!settings) return;
    const prodNames =
      s.items && s.items.length > 0
        ? s.items.map((i) => `${i.quantity}x ${i.productNameEsSnapshot}`).join(', ')
        : 'su orden';
    const msg = renderCustomerMessageEs(settings.messageTemplateEs, {
      nombre: s.customerName.split(' ')[0] || s.customerName,
      producto: prodNames,
      codigo: s.trackingCode,
      link: getPublicLink(s.trackingCode),
      plazo: s.shippingModel?.nameEs || 'Express',
      marca: settings.brandName
    });
    await navigator.clipboard.writeText(msg);
    toast('Notificação em espanhol copiada.', 'info');
  };

  const handleAdvanceStatus = async (s: Shipment) => {
    const nextSt = STATUS_METADATA[s.currentStatus]?.nextLogicalStatus;
    if (!nextSt) return;
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/shipments/${s.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ADVANCE_NEXT_STATUS' })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao avançar etapa.', 'error');
      } else {
        if (data.shopifyPushWarning) {
          toast(
            `${s.trackingCode} → ${STATUS_METADATA[nextSt].shortPt} (Aviso Shopify: ${data.shopifyPushWarning})`,
            'info'
          );
        } else {
          toast(
            s.shopifyOrderId
              ? `${s.trackingCode} → ${STATUS_METADATA[nextSt].shortPt} (Processado na Shopify!)`
              : `${s.trackingCode} → ${STATUS_METADATA[nextSt].shortPt}`,
            'success'
          );
        }
        fetchDashboard();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveShopify = async (s: Shipment, forceLocalOnly = false) => {
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/shipments/${s.id}/approve-shopify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceLocalOnly })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Falha ao enviar fulfillment.', 'error');
        fetchDashboard();
      } else {
        toast(
          forceLocalOnly
            ? `Guia ${s.trackingCode} ativada localmente e automação iniciada!`
            : `Guia ${s.trackingCode} sincronizada com a Shopify com sucesso!`,
          'success'
        );
        fetchDashboard();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handlePushAppmax = async (s: Shipment) => {
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/shipments/${s.id}/push-appmax`, {
        method: 'POST'
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Falha ao enviar rastreio para a Appmax.', 'error');
        fetchDashboard();
      } else {
        toast(`Código ${s.trackingCode} enviado para o pedido #${data.orderId} na Appmax!`, 'success');
        fetchDashboard();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickToggleOption = async (
    s: Shipment,
    field: 'partnerHandoffEnabled' | 'absentRetryEnabled'
  ) => {
    setBusyId(s.id);
    try {
      const nextVal = !s[field];
      const res = await fetch(`/api/admin/shipments/${s.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: nextVal })
      });
      if (res.ok) {
        const label =
          field === 'partnerHandoffEnabled'
            ? 'Transportadora Parceira (+24h)'
            : 'Ciclo 3 Tentativas (+5d úteis)';
        toast(
          `${s.trackingCode}: ${label} ${nextVal ? 'ATIVADO (prazo recalculado)' : 'DESATIVADO'}.`,
          'info'
        );
        fetchDashboard();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkApproveShopify = async (forceLocalOnly = false) => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch('/api/admin/shipments/bulk-approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shipmentIds: selectedIds, forceLocalOnly })
      });
      const data = await res.json();
      if (res.ok) {
        if (data.failed > 0) {
          const sampleErr = data.errors?.[0]?.error || 'Erro ao comunicar com Shopify';
          toast(
            `${data.approved} sincronizada(s), ${data.failed} falha(s): ${sampleErr}`,
            data.approved > 0 ? 'info' : 'error'
          );
        } else {
          toast(
            forceLocalOnly
              ? `${data.approved} guia(s) ativada(s) localmente!`
              : `${data.approved} guia(s) sincronizada(s) com a Shopify!`,
            'success'
          );
          setSelectedIds([]);
        }
        fetchDashboard();
      } else {
        toast(data.error || 'Erro na aprovação em lote.', 'error');
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const scopeTitle = selectedStore
    ? selectedStore.storeLabel
    : selectedStoreId === 'MANUAL'
      ? 'Guias Manuais / Avulsas'
      : 'Todas as Lojas';

  return (
    <div className="space-y-5">
      {/* Clean Corporate Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
              Guias de Rastreamento
            </h1>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-900 text-white">
              {scopeTitle}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {selectedStore
              ? `Exibindo exclusivamente pedidos e guias da loja ${selectedStore.shopDomain}`
              : 'Controle centralizado de remessas e sincronização de pedidos Shopify (AR · CL · CO · MX)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={fetchDashboard}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-3 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => setShowAppmaxExport(true)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 text-xs font-semibold text-emerald-900 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Exportar CSV Appmax
          </button>
          <button
            type="button"
            onClick={() => setShowSmartImport(true)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 hover:bg-blue-100 px-3 text-xs font-semibold text-blue-900 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-700" />
            Importar Texto / Pedidos
          </button>
          <Link
            href="/admin/produtos"
            className="h-8 inline-flex items-center rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-3 text-xs font-medium text-slate-700"
          >
            Produtos desta Loja
          </Link>
          <Link
            href="/admin/rastreios/novo"
            className="h-8 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs px-3.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Emitir guia
          </Link>
        </div>
      </div>

      {/* Unified Enterprise Metric Bar */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Guias ativas</span>
          <span className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5 block">
            {metrics.totalActive}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Em preparação</span>
          <span className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5 block">
            {metrics.preparing}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Em trânsito</span>
          <span className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5 block">
            {metrics.inTransit}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Em rota hoje</span>
          <span className="text-xl font-semibold text-blue-700 tabular-nums mt-0.5 block">
            {metrics.outForDelivery}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Entregues</span>
          <span className="text-xl font-semibold text-emerald-700 tabular-nums mt-0.5 block">
            {metrics.delivered}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Exceções</span>
          <span className="text-xl font-semibold text-rose-700 tabular-nums mt-0.5 block">
            {metrics.exceptions}
          </span>
        </div>
      </div>

      {/* Per-Store Presets & Bulk Edit */}
      {selectedStore && (
        <StoreBulkPresetPanel
          store={selectedStore}
          shippingModels={shippingModels}
          selectedIds={selectedIds}
          onApplied={() => {
            refreshStores();
            fetchDashboard();
          }}
        />
      )}

      {/* Pending Shopify Callout */}
      {metrics.pendingShopifyApproval > 0 && (
        <div className="bg-white border border-slate-200 border-l-4 border-l-slate-900 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <strong className="font-semibold text-slate-900">
              {metrics.pendingShopifyApproval} pedido(s) importado(s) da Shopify
            </strong>{' '}
            aguardando liberação de fulfillment e notificação ao destinatário
            {selectedStore ? ` (${selectedStore.storeLabel})` : ''}.
            {metrics.syncErrorCount ? (
              <span className="text-rose-700 font-medium ml-1">
                • {metrics.syncErrorCount} com alerta de permissão (reautorize OAuth em Integrações Shopify se usar 3PL ou ative localmente).
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() =>
                setShopifySyncStatus(
                  shopifySyncStatus === 'PENDING_APPROVAL' ? 'ALL' : 'PENDING_APPROVAL'
                )
              }
              className="text-xs font-semibold text-slate-900 hover:underline cursor-pointer"
            >
              {shopifySyncStatus === 'PENDING_APPROVAL'
                ? 'Exibir todas as guias'
                : 'Filtrar fila pendente →'}
            </button>
          </div>
        </div>
      )}

      {/* Compact Filter Bar + Table Container */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        {/* Toolbar */}
        <div className="p-3 border-b border-slate-200 bg-slate-50/50 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
            <div className="lg:col-span-4 relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar guia, destinatário, cidade ou #pedido..."
                className="w-full h-8 rounded-md border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-none focus:border-slate-900"
              >
                <option value="ALL">País: Todos</option>
                {COUNTRY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.namePt}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-none focus:border-slate-900"
              >
                <option value="ALL">Status: Todos</option>
                {ALL_STATUSES.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.shortPt}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={shippingModelId}
                onChange={(e) => setShippingModelId(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-none focus:border-slate-900"
              >
                <option value="ALL">Serviço: Todos</option>
                {shippingModels.map((sm) => (
                  <option key={sm.id} value={sm.id}>
                    {sm.namePt}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={shopifySyncStatus}
                onChange={(e) => setShopifySyncStatus(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-none focus:border-slate-900"
              >
                <option value="ALL">Fila: Todas</option>
                <option value="PENDING_APPROVAL">Pendente / Aguardando</option>
                <option value="SYNCED">Sincronizado Shopify</option>
                <option value="SYNC_ERROR">Com Alerta Sync</option>
                <option value="MANUAL">Emissão manual</option>
              </select>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-white rounded-md px-3 py-2 text-xs">
              <span>{selectedIds.length} guia(s) selecionada(s)</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setSelectedIds([])}
                  className="text-slate-300 hover:text-white px-2 cursor-pointer"
                >
                  Desmarcar
                </button>
                <button
                  onClick={() => setShowAppmaxExport(true)}
                  className="inline-flex items-center gap-1.5 rounded border border-emerald-500/60 bg-emerald-600 text-white font-semibold px-2.5 py-1 hover:bg-emerald-500 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3 h-3" />
                  CSV Appmax ({selectedIds.length})
                </button>
                <button
                  onClick={() => handleBulkApproveShopify(true)}
                  disabled={bulkBusy}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-600 bg-slate-800 text-white font-medium px-2.5 py-1 hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Ativar Rastreio Local
                </button>
                <button
                  onClick={() => handleBulkApproveShopify(false)}
                  disabled={bulkBusy}
                  className="inline-flex items-center gap-1.5 rounded bg-white text-slate-900 font-semibold px-2.5 py-1 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3 h-3" />
                  {bulkBusy ? 'Sincronizando...' : 'Aprovar e enviar p/ Shopify'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* High-Density Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-white text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    checked={shipments.length > 0 && selectedIds.length === shipments.length}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? shipments.map((s) => s.id) : [])
                    }
                    className="rounded border-slate-300"
                  />
                </th>
                <th className="py-2.5 px-3">N.º da Guia</th>
                <th className="py-2.5 px-3">Destinatário / Local</th>
                <th className="py-2.5 px-3">Conteúdo</th>
                <th className="py-2.5 px-3">Serviço</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-4 text-right">Operação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {shipments.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Nenhum pedido encontrado nesta loja/filtro. Clique em &ldquo;Sincronizar Pedidos & Produtos&rdquo; na barra superior para buscar na Shopify.
                  </td>
                </tr>
              )}

              {shipments.map((s) => {
                const nextSt = STATUS_METADATA[s.currentStatus]?.nextLogicalStatus;
                const firstItem = s.items?.[0];
                const needsApproval =
                  s.shopifySyncStatus === 'PENDING_APPROVAL' ||
                  s.shopifySyncStatus === 'SYNC_ERROR';

                return (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pl-4 pr-2 align-middle">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(s.id)}
                        onChange={() => toggleSelect(s.id)}
                        className="rounded border-slate-300"
                      />
                    </td>

                    <td className="py-3 px-3 align-middle whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded">
                          {s.countryCode}
                        </span>
                        <Link
                          href={`/admin/rastreios/${s.id}`}
                          className="font-mono font-semibold text-slate-900 hover:underline"
                        >
                          {s.trackingCode}
                        </Link>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <span>{s.shopifyOrderNumber ? `Shopify ${s.shopifyOrderNumber}` : 'Manual'}</span>
                        {selectedStoreId === 'ALL' && s.shopifyStoreLabel && (
                          <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-1.5 rounded">
                            {s.shopifyStoreLabel}
                          </span>
                        )}
                        <span>·</span>
                        <span>{formatDateTimePt(s.createdAt).slice(0, 10)}</span>
                        {s.shopifyOrderId &&
                          s.shopifySyncStatus === 'SYNCED' &&
                          s.shopifyFulfillmentId &&
                          !s.shopifyFulfillmentId.startsWith('local_') &&
                          !s.shopifyFulfillmentId.startsWith('synced_') &&
                          !s.shopifyFulfillmentId.startsWith('demo_') && (
                            <span className="text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 rounded">
                              ✓ Processado Shopify
                            </span>
                          )}
                        {s.shopifySyncStatus === 'PENDING_APPROVAL' && (
                          <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 rounded">
                            Não processado Shopify
                          </span>
                        )}
                        {s.shopifySyncStatus === 'SYNC_ERROR' && (
                          <span
                            title={s.shopifySyncError || 'Erro ao enviar fulfillment para Shopify'}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-1.5 rounded cursor-help"
                          >
                            <AlertCircle className="w-2.5 h-2.5" />
                            Erro Sync
                          </span>
                        )}
                        {s.gatewayOrderId && s.appmaxSyncStatus === 'SYNCED' && (
                          <span className="text-[10px] font-medium text-blue-800 bg-blue-50 border border-blue-200 px-1.5 rounded">
                            ✓ Appmax #{s.gatewayOrderId}
                          </span>
                        )}
                        {s.gatewayOrderId && s.appmaxSyncStatus === 'ERROR' && (
                          <span
                            title={s.appmaxSyncError || 'Erro ao enviar código para Appmax'}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-1.5 rounded cursor-help"
                          >
                            <AlertCircle className="w-2.5 h-2.5" />
                            Erro Appmax
                          </span>
                        )}
                        {s.refundData && (
                          <Link
                            href="/admin/reembolsos"
                            className={`text-[10px] font-medium px-1.5 rounded border ${
                              s.refundData.status === 'APPROVED'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : s.refundData.status === 'SECURITY_FORM_REQUIRED'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-rose-50 text-rose-800 border-rose-200'
                            }`}
                          >
                            {s.refundData.status === 'APPROVED'
                              ? 'Reembolsado'
                              : s.refundData.status === 'SECURITY_FORM_REQUIRED'
                                ? '2º Form. Seg.'
                                : 'Pediu Reembolso'}
                          </Link>
                        )}
                      </div>
                      {s.shopifySyncStatus === 'SYNC_ERROR' && s.shopifySyncError && (
                        <p className="text-[10px] text-rose-600 max-w-[230px] truncate mt-0.5" title={s.shopifySyncError}>
                          {s.shopifySyncError}
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-3 align-middle">
                      <p className="font-medium text-slate-900 truncate max-w-[190px]">
                        {s.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate max-w-[190px]">
                        {s.city}, {s.state}
                      </p>
                    </td>

                    <td className="py-3 px-3 align-middle">
                      {firstItem ? (
                        <div className="flex items-center gap-2 max-w-[200px]">
                          {firstItem.productImageSnapshot ? (
                            <img
                              src={firstItem.productImageSnapshot}
                              alt={firstItem.productNameEsSnapshot}
                              className="w-7 h-7 rounded border border-slate-200 object-cover bg-slate-50 shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                              <Package className="w-3.5 h-3.5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-slate-800 font-medium truncate">
                              {firstItem.quantity}× {firstItem.productNameEsSnapshot}
                            </p>
                            {firstItem.variantLabel && (
                              <p className="text-[11px] text-slate-400 truncate">
                                {firstItem.variantLabel}
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3 px-3 align-middle whitespace-nowrap">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-slate-800 font-medium">
                          {s.shippingModel?.namePt.replace(/\s*\(.*\)/, '') || 'Padrão'}
                        </p>
                        <span className="text-[10px] font-mono text-slate-400">
                          até {formatDateTimePt(s.estimatedMax).slice(0, 5)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => handleQuickToggleOption(s, 'partnerHandoffEnabled')}
                          title="Clique para ativar/desativar Transferência p/ Transportadora Parceira (+24h)"
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                            s.partnerHandoffEnabled
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-700'
                          }`}
                        >
                          Parceira +24h: {s.partnerHandoffEnabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => handleQuickToggleOption(s, 'absentRetryEnabled')}
                          title="Clique para ativar/desativar Ausente & 3 Tentativas (+5 dias úteis)"
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                            s.absentRetryEnabled
                              ? 'bg-amber-50 text-amber-900 border-amber-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-700'
                          }`}
                        >
                          3 Tentativas +5d: {s.absentRetryEnabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </td>

                    <td className="py-3 px-3 align-middle whitespace-nowrap">
                      <StatusBadge status={s.currentStatus} lang="pt" />
                    </td>

                    <td className="py-3 pl-3 pr-4 align-middle whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        {needsApproval ? (
                          <>
                            <button
                              onClick={() => handleApproveShopify(s, false)}
                              disabled={busyId === s.id}
                              className="h-7 inline-flex items-center gap-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium px-2.5 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3 h-3" />
                              {s.shopifySyncStatus === 'SYNC_ERROR' ? 'Tentar Sync' : 'Aprovar'}
                            </button>
                            {s.shopifySyncStatus === 'SYNC_ERROR' && (
                              <button
                                onClick={() => handleApproveShopify(s, true)}
                                disabled={busyId === s.id}
                                title="Ativar guia e e-mail no LogiRutas mesmo sem criar fulfillment na Shopify"
                                className="h-7 inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold px-2 cursor-pointer disabled:opacity-50"
                              >
                                Ativar Local
                              </button>
                            )}
                          </>
                        ) : s.shopifyOrderId ? (
                          <button
                            onClick={() => handleApproveShopify(s, false)}
                            disabled={busyId === s.id}
                            title="Reenviar código de rastreio e marcar como Processado na Shopify"
                            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        ) : null}

                        {s.gatewayOrderId && s.appmaxSyncStatus !== 'SYNCED' && (
                          <button
                            onClick={() => handlePushAppmax(s)}
                            disabled={busyId === s.id}
                            title={`Enviar código ${s.trackingCode} direto para a Appmax (Pedido #${s.gatewayOrderId})`}
                            className="h-7 inline-flex items-center gap-1 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900 text-[11px] font-semibold px-2 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3 h-3 text-blue-700" />
                            Appmax
                          </button>
                        )}

                        {nextSt && (
                          <button
                            onClick={() => handleAdvanceStatus(s)}
                            disabled={busyId === s.id}
                            title={`Avançar para: ${STATUS_METADATA[nextSt].shortPt}`}
                            className="h-7 inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium px-2 cursor-pointer disabled:opacity-50"
                          >
                            <span>Avançar</span>
                            <ChevronRight className="w-3 h-3 text-slate-400" />
                          </button>
                        )}

                        <button
                          onClick={() => handleCopyLink(s.trackingCode)}
                          title="Copiar link de rastreio"
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleCopySpanishMessage(s)}
                          title="Copiar notificação em espanhol"
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>

                        <Link
                          href={`/track/${s.trackingCode}`}
                          target="_blank"
                          title="Visualizar página pública"
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>

                        <Link
                          href={`/admin/rastreios/${s.id}`}
                          className="h-7 inline-flex items-center rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-[11px] font-medium px-2.5"
                        >
                          Gerenciar
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <AppmaxCsvExportModal
        open={showAppmaxExport}
        onClose={() => setShowAppmaxExport(false)}
        shopifyStoreId={selectedStoreId}
        storeLabel={scopeTitle}
        selectedIds={selectedIds}
      />

      <SmartBulkImportModal
        open={showSmartImport}
        onClose={() => setShowSmartImport(false)}
        shippingModels={shippingModels}
        onImported={fetchDashboard}
        onOpenAppmaxExport={() => setShowAppmaxExport(true)}
      />
    </div>
  );
}
