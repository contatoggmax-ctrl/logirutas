'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  Search,
  Copy,
  ChevronRight,
  ExternalLink,
  Send,
  Package,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Sparkles,
  MoreHorizontal
} from 'lucide-react';
import { PortalSettings, Shipment, ShippingModel } from '@/lib/types';
import { COUNTRY_LIST } from '@/lib/constants/countries';
import { ALL_STATUSES, STATUS_METADATA } from '@/lib/constants/statuses';
import { renderCustomerMessageEs } from '@/lib/utils/privacy';
import { formatDateTimePt } from '@/lib/utils/dates';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAdminStore } from '@/components/admin/AdminStoreContext';
import { BulkOrderEditorPanel } from '@/components/admin/BulkOrderEditorPanel';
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
  const { selectedStoreId, selectedStore, loadingStores, syncVersion, refreshStores } =
    useAdminStore();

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
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [bulkOpenSignal, setBulkOpenSignal] = useState(0);

  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [shopifySyncStatus, setShopifySyncStatus] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    setSelectedIds([]);
  }, [selectedStoreId, dateFrom, dateTo]);

  const fetchDashboard = useCallback(async () => {
    if (loadingStores) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (country !== 'ALL') params.set('country', country);
      if (status !== 'ALL') params.set('status', status);
      if (shopifySyncStatus !== 'ALL') params.set('shopifySyncStatus', shopifySyncStatus);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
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
    shopifySyncStatus,
    dateFrom,
    dateTo,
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
      cfg && !cfg.includes('.vercel.app') && !cfg.includes('localhost:')
        ? cfg === 'https://logirutas.com'
          ? 'https://www.logirutas.com'
          : cfg
        : origin && !origin.includes('.vercel.app') && !origin.includes('localhost:')
          ? origin
          : 'https://www.logirutas.com';
    return `${base.replace(/\/$/, '')}/track/${code}`;
  };

  const handleCopyLink = async (code: string) => {
    await navigator.clipboard.writeText(getPublicLink(code));
    toast(`Link da guia ${code} copiado.`, 'info');
  };

  const handleDownloadProcessedProductsCsv = (onlySelected = false) => {
    const baseList = onlySelected
      ? shipments.filter((s) => selectedIds.includes(s.id))
      : shipments;

    const processedList = baseList.filter(
      (s) =>
        Boolean(s.trackingCode) &&
        (onlySelected ||
          s.shopifySyncStatus === 'SYNCED' ||
          s.shopifySyncStatus === 'MANUAL' ||
          s.appmaxSyncStatus === 'SYNCED')
    );

    const target = processedList.length > 0 ? processedList : baseList;
    if (target.length === 0) {
      toast('Nenhum pedido processado nesta lista para baixar.', 'error');
      return;
    }

    const esc = (v: string) => {
      const clean = (v || '').replace(/\r?\n/g, ' ').trim();
      return clean.includes(',') || clean.includes('"')
        ? `"${clean.replace(/"/g, '""')}"`
        : clean;
    };

    const header = [
      'ID_Pedido',
      'Produtos_Processados',
      'Cliente',
      'Email',
      'CPF_Documento',
      'Codigo_Rastreamento',
      'Link_Rastreamento',
      'Status',
      'Pais',
      'Data_Compra'
    ].join(',');

    const rows = target.map((s) => {
      const orderRef = (
        s.gatewayOrderId ||
        s.shopifyOrderNumber ||
        s.shopifyOrderId ||
        s.trackingCode
      ).replace(/^#/, '');
      const prods =
        (s.items || [])
          .map(
            (i) =>
              `${i.quantity}x ${i.productNameEsSnapshot}${
                i.variantLabel ? ` (${i.variantLabel})` : ''
              }`
          )
          .join(' | ') || 'Produto padrão';
      const rawEmail = (s.customerEmail || '').trim();
      const email = rawEmail === 'cliente@comprador.com' ? '' : rawEmail;
      const doc = (s.customerDocument || '').toString().replace(/\D/g, '');
      const statusPt = STATUS_METADATA[s.currentStatus]?.shortPt || s.currentStatus;
      const dt = (s.orderCreatedAt || s.createdAt || '').slice(0, 10);

      return [
        orderRef,
        prods,
        s.customerName || '',
        email,
        doc,
        s.trackingCode,
        getPublicLink(s.trackingCode),
        statusPt,
        s.countryCode,
        dt
      ]
        .map(esc)
        .join(',');
    });

    const blob = new Blob([`\uFEFF${[header, ...rows].join('\n')}`], {
      type: 'text/csv;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pedidos_produtos_processados_${target.length}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`CSV com ${target.length} pedido(s)/produto(s) processados baixado!`, 'success');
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
        toast(`${s.trackingCode} → ${STATUS_METADATA[nextSt].shortPt}`, 'success');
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
      } else {
        toast(
          forceLocalOnly
            ? `Guia ${s.trackingCode} ativada localmente!`
            : `Guia ${s.trackingCode} sincronizada com a Shopify!`,
          'success'
        );
      }
      fetchDashboard();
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
      } else {
        toast(`Código ${s.trackingCode} enviado para o pedido #${data.orderId} na Appmax!`, 'success');
      }
      fetchDashboard();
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
        toast(
          `${s.trackingCode}: ${
            field === 'partnerHandoffEnabled' ? 'Parceira +24h' : '3 Tentativas +5d'
          } ${nextVal ? 'ON' : 'OFF'}.`,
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
          toast(
            `${data.approved} sincronizada(s), ${data.failed} falha(s).`,
            data.approved > 0 ? 'info' : 'error'
          );
        } else {
          toast(`${data.approved} guia(s) sincronizada(s)!`, 'success');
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
      ? 'Guias Avulsas / Appmax'
      : 'Todas as Lojas';

  return (
    <div className="space-y-4">
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
              Pedidos &amp; Rastreios
            </h1>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-200/70 text-slate-800">
              {scopeTitle}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Gerencie suas guias, aprove envios da Shopify e acompanhe entregas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSmartImport(true)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-slate-600" />
            Importar Texto
          </button>
          <button
            type="button"
            onClick={() => setShowAppmaxExport(true)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Exportar CSV
          </button>
          <Link
            href="/admin/rastreios/novo"
            className="h-8 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs px-3.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Guia
          </Link>
        </div>
      </div>

      {/* Compact 4-Metric Summary */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Guias Ativas</span>
          <span className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5 block">
            {metrics.totalActive}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Em Preparação</span>
          <span className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5 block">
            {metrics.preparing}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Em Trânsito / Rota</span>
          <span className="text-xl font-semibold text-blue-700 tabular-nums mt-0.5 block">
            {metrics.inTransit + metrics.outForDelivery}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Entregues</span>
          <span className="text-xl font-semibold text-emerald-700 tabular-nums mt-0.5 block">
            {metrics.delivered}
          </span>
        </div>
      </div>

      {/* Unified Bulk Order Editor (Always available: Todas as Lojas, Shopify Store, or Appmax/Manuais) */}
      <BulkOrderEditorPanel
        mode="SHOPIFY_OR_GLOBAL"
        scopeId={selectedStoreId}
        scopeLabel={scopeTitle}
        shopifyStore={selectedStore}
        shippingModels={shippingModels}
        selectedIds={selectedIds}
        visibleIds={shipments.map((s) => s.id)}
        forceOpenSignal={bulkOpenSignal}
        onApplied={() => {
          refreshStores();
          fetchDashboard();
        }}
      />

      {/* Pending Shopify Callout */}
      {metrics.pendingShopifyApproval > 0 && (
        <div className="bg-white border border-slate-200 border-l-4 border-l-slate-900 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-700">
            <strong className="text-slate-900">
              {metrics.pendingShopifyApproval} pedido(s) da Shopify
            </strong>{' '}
            aguardando aprovação de envio.
          </span>
          <button
            onClick={() =>
              setShopifySyncStatus(
                shopifySyncStatus === 'PENDING_APPROVAL' ? 'ALL' : 'PENDING_APPROVAL'
              )
            }
            className="font-semibold text-slate-900 hover:underline cursor-pointer"
          >
            {shopifySyncStatus === 'PENDING_APPROVAL' ? 'Mostrar todos' : 'Filtrar pendentes →'}
          </button>
        </div>
      )}

      {/* Clean Filter Bar + Zero-Horizontal-Scroll Table */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs">
        <div className="p-3 border-b border-slate-200 bg-slate-50/50 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
            <div className="lg:col-span-6 relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar guia, cliente, e-mail, cidade ou #pedido..."
                className="w-full h-8 rounded-md border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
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
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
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
                value={shopifySyncStatus}
                onChange={(e) => setShopifySyncStatus(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="ALL">Origem: Todas</option>
                <option value="PENDING_APPROVAL">Pendentes Shopify</option>
                <option value="SYNCED">Processados Shopify</option>
                <option value="MANUAL">Appmax / Manuais</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[11px] font-semibold text-slate-600">Filtrar por período:</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                title="Data inicial"
              />
              <span className="text-slate-400 text-[11px]">até</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                title="Data final"
              />
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] text-slate-600 cursor-pointer"
                >
                  Limpar datas
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(dateFrom || dateTo) && (
                <span className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                  {shipments.length} pedido(s) neste período — alterações só afetam este filtro
                </span>
              )}

              {shipments.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadProcessedProductsCsv(selectedIds.length > 0)
                  }
                  title="Baixa a planilha CSV dos pedidos e produtos já processados exibidos na lista"
                  className="h-7 inline-flex items-center gap-1.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-2.5 text-[11px] font-semibold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  Baixar CSV Produtos Processados (
                  {selectedIds.length > 0 ? selectedIds.length : shipments.length})
                </button>
              )}
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-white rounded-md px-3 py-2 text-xs">
              <span className="font-medium">{selectedIds.length} selecionada(s)</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setSelectedIds([])}
                  className="text-slate-300 hover:text-white px-2 cursor-pointer"
                >
                  Desmarcar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkOpenSignal((n) => n + 1);
                    window.scrollTo({ top: 180, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 bg-slate-800 text-white font-semibold px-2.5 py-1 hover:bg-slate-700 cursor-pointer"
                >
                  Editar em Massa ({selectedIds.length})
                </button>
                <button
                  onClick={() => setShowAppmaxExport(true)}
                  className="inline-flex items-center gap-1 rounded bg-emerald-600 text-white font-semibold px-2.5 py-1 hover:bg-emerald-500 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3 h-3" />
                  CSV ({selectedIds.length})
                </button>
                <button
                  onClick={() => handleBulkApproveShopify(true)}
                  disabled={bulkBusy}
                  className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-800 text-white px-2.5 py-1 hover:bg-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Ativar Local
                </button>
                <button
                  onClick={() => handleBulkApproveShopify(false)}
                  disabled={bulkBusy}
                  className="inline-flex items-center gap-1 rounded bg-white text-slate-900 font-semibold px-2.5 py-1 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3 h-3" />
                  {bulkBusy ? 'Enviando...' : 'Aprovar na Shopify'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Zero-Scroll Responsive Table */}
        <div className="w-full">
          <table className="w-full lg:table-fixed text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-white text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pl-4 pr-2 w-9">
                  <input
                    type="checkbox"
                    checked={shipments.length > 0 && selectedIds.length === shipments.length}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? shipments.map((s) => s.id) : [])
                    }
                    className="rounded border-slate-300"
                  />
                </th>
                <th className="py-2.5 px-3 lg:w-[23%]">Guia &amp; Pedido</th>
                <th className="py-2.5 px-3 lg:w-[34%]">Cliente &amp; Produto</th>
                <th className="py-2.5 px-3 lg:w-[21%]">Status &amp; Prazo</th>
                <th className="py-2.5 pl-3 pr-4 lg:w-[22%] text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {shipments.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Nenhuma guia encontrada neste filtro.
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
                    <td className="py-3 pl-4 pr-2 align-top">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(s.id)}
                        onChange={() => toggleSelect(s.id)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                    </td>

                    {/* Column 1: Guide & Order Origin */}
                    <td className="py-3 px-3 align-top min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded shrink-0">
                          {s.countryCode}
                        </span>
                        <Link
                          href={`/admin/rastreios/${s.id}`}
                          className="font-mono font-semibold text-slate-900 hover:underline truncate"
                        >
                          {s.trackingCode}
                        </Link>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                        <span className="truncate">
                          {s.gatewayOrderId
                            ? `Appmax #${s.gatewayOrderId}`
                            : s.shopifyOrderNumber
                              ? `Shopify ${s.shopifyOrderNumber}`
                              : 'Manual'}
                        </span>
                        <span>·</span>
                        <span>{formatDateTimePt(s.orderCreatedAt || s.createdAt).slice(0, 10)}</span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {selectedStoreId === 'ALL' && s.shopifyStoreLabel && (
                          <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded truncate max-w-[140px]">
                            {s.shopifyStoreLabel}
                          </span>
                        )}
                        {s.shopifySyncStatus === 'PENDING_APPROVAL' && (
                          <span className="text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            Pendente Shopify
                          </span>
                        )}
                        {s.shopifySyncStatus === 'SYNC_ERROR' && (
                          <span
                            title={s.shopifySyncError || 'Erro Shopify'}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded"
                          >
                            <AlertCircle className="w-2.5 h-2.5" />
                            Alerta Shopify
                          </span>
                        )}
                        {s.shopifyOrderId && s.shopifySyncStatus === 'SYNCED' && (
                          <span className="text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                            ✓ Shopify
                          </span>
                        )}
                        {s.gatewayOrderId && s.appmaxSyncStatus === 'SYNCED' && (
                          <span className="text-[10px] font-medium text-blue-800 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                            ✓ Appmax
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Column 2: Customer + Product stacked cleanly */}
                    <td className="py-3 px-3 align-top min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {s.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {s.city}, {s.state}
                      </p>

                      {firstItem && (
                        <div className="mt-1.5 flex items-center gap-1.5 min-w-0">
                          {firstItem.productImageSnapshot ? (
                            <img
                              src={firstItem.productImageSnapshot}
                              alt=""
                              className="w-5 h-5 rounded border border-slate-200 object-cover bg-slate-50 shrink-0"
                            />
                          ) : (
                            <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className="text-[11px] text-slate-600 truncate">
                            {firstItem.quantity}× {firstItem.productNameEsSnapshot}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Column 3: Status + Delivery Rules */}
                    <td className="py-3 px-3 align-top min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={s.currentStatus} lang="pt" />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 truncate">
                        {s.shippingModel?.namePt.replace(/\s*\(.*\)/, '') || 'Padrão'} · até{' '}
                        {formatDateTimePt(s.estimatedMax).slice(0, 5)}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => handleQuickToggleOption(s, 'partnerHandoffEnabled')}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                            s.partnerHandoffEnabled
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-700'
                          }`}
                        >
                          +24h: {s.partnerHandoffEnabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => handleQuickToggleOption(s, 'absentRetryEnabled')}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                            s.absentRetryEnabled
                              ? 'bg-amber-50 text-amber-900 border-amber-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-700'
                          }`}
                        >
                          3 Tent.: {s.absentRetryEnabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </td>

                    {/* Column 4: Compact Actions (Never overflows horizontally!) */}
                    <td className="py-3 pl-3 pr-4 align-top text-right">
                      <div className="inline-flex items-center justify-end gap-1 relative">
                        {needsApproval ? (
                          <button
                            onClick={() => handleApproveShopify(s, false)}
                            disabled={busyId === s.id}
                            className="h-7 inline-flex items-center gap-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium px-2.5 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" />
                            Aprovar
                          </button>
                        ) : nextSt ? (
                          <button
                            onClick={() => handleAdvanceStatus(s)}
                            disabled={busyId === s.id}
                            title={`Avançar para: ${STATUS_METADATA[nextSt].shortPt}`}
                            className="h-7 inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium px-2 cursor-pointer disabled:opacity-50"
                          >
                            <span>Avançar</span>
                            <ChevronRight className="w-3 h-3 text-slate-400" />
                          </button>
                        ) : null}

                        <button
                          onClick={() => handleCopyLink(s.trackingCode)}
                          title="Copiar link de rastreio"
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <Link
                          href={`/admin/rastreios/${s.id}`}
                          className="h-7 inline-flex items-center rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-[11px] font-medium px-2"
                        >
                          Abrir
                        </Link>

                        {/* More Actions Dropdown */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuId((prev) => (prev === s.id ? null : s.id))
                            }
                            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>

                          {openMenuId === s.id && (
                            <>
                              <div
                                className="fixed inset-0 z-20"
                                onClick={() => setOpenMenuId(null)}
                              />
                              <div className="absolute right-0 mt-1 w-48 rounded-md border border-slate-200 bg-white shadow-lg py-1 z-30 text-left text-xs">
                                <Link
                                  href={`/track/${s.trackingCode}`}
                                  target="_blank"
                                  onClick={() => setOpenMenuId(null)}
                                  className="flex items-center justify-between px-3 py-1.5 text-slate-700 hover:bg-slate-50"
                                >
                                  <span>Ver página pública</span>
                                  <ExternalLink className="w-3 h-3 text-slate-400" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    handleCopySpanishMessage(s);
                                  }}
                                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Copiar mensagem (ES)
                                </button>
                                {s.shopifySyncStatus === 'SYNC_ERROR' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleApproveShopify(s, true);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-emerald-700 font-medium hover:bg-emerald-50 cursor-pointer"
                                  >
                                    Ativar guia localmente
                                  </button>
                                )}
                                {s.shopifyOrderId && !needsApproval && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleApproveShopify(s, false);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    Reenviar p/ Shopify
                                  </button>
                                )}
                                {s.gatewayOrderId && s.appmaxSyncStatus !== 'SYNCED' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handlePushAppmax(s);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-blue-700 font-medium hover:bg-blue-50 cursor-pointer"
                                  >
                                    Liberar na Appmax
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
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
        initialDateFrom={dateFrom}
        initialDateTo={dateTo}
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
