'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Plug,
  CheckCircle2,
  Copy,
  RefreshCw,
  Trash2,
  Edit3,
  DownloadCloud,
  Mail,
  Send,
  ShieldCheck,
  Upload,
  Package,
  Search,
  ExternalLink,
  MessageSquare,
  ChevronRight,
  Layers,
  AlertCircle,
  FileSpreadsheet,
  Settings2
} from 'lucide-react';
import {
  AppmaxAccount,
  CountryCode,
  PortalSettings,
  Product,
  Shipment,
  ShippingModel
} from '@/lib/types';
import { COUNTRY_LIST } from '@/lib/constants/countries';
import { ALL_STATUSES, STATUS_METADATA } from '@/lib/constants/statuses';
import { formatDateTimePt } from '@/lib/utils/dates';
import { renderCustomerMessageEs } from '@/lib/utils/privacy';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { AppmaxCsvExportModal } from '@/components/admin/AppmaxCsvExportModal';

interface BatchOrderRow {
  orderId: string;
  ok: boolean;
  matchedAccountId?: string;
  matchedStoreLabel?: string;
  shipmentId?: string;
  created?: boolean;
  linkedExisting?: boolean;
  trackingCode?: string;
  emailSent?: boolean;
  appmaxSynced?: boolean;
  error?: string;
  preview?: {
    orderId: string;
    status: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string | null;
    customerDocument: string | null;
    countryCode: string;
    addressSummary: string;
    productsSummary: string;
    alreadyImported: boolean;
    existingTrackingCode: string | null;
    matchReason?: string | null;
    appmaxSyncStatus?: string | null;
  };
}

function parseOrderIdsFromText(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,;|\n"']+/)
        .map((s) => s.trim().replace(/^#/, ''))
        .filter((s) => /^\d{5,15}$/.test(s))
    )
  );
}

export default function AdminAppmaxPage() {
  const { toast } = useToast();

  // Core data
  const [accounts, setAccounts] = useState<AppmaxAccount[]>([]);
  const [shippingModels, setShippingModels] = useState<ShippingModel[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [settings, setSettings] = useState<PortalSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingShipments, setLoadingShipments] = useState(true);
  const [originUrl, setOriginUrl] = useState('https://logirutas.vercel.app');

  // Store tab & credentials drawer
  const [selectedAccountId, setSelectedAccountId] = useState<string>('ALL');
  const [showCredentialsPanel, setShowCredentialsPanel] = useState(false);

  // Batch Preset Configuration (Product + Delivery Redefinition + Contingencies)
  const [presetCountry, setPresetCountry] = useState<string>('AR');
  const [presetShippingModelId, setPresetShippingModelId] = useState<string>('sla-express-24-48');
  const [presetProductId, setPresetProductId] = useState<string>('KEEP');
  const [customProductNameEs, setCustomProductNameEs] = useState<string>('');
  const [customProductImageUrl, setCustomProductImageUrl] = useState<string>('');
  const [presetVariantLabel, setPresetVariantLabel] = useState<string>('');
  const [presetPartnerHandoff, setPresetPartnerHandoff] = useState<boolean>(false);
  const [presetAbsentRetry, setPresetAbsentRetry] = useState<boolean>(false);
  const [batchPushTracking, setBatchPushTracking] = useState<boolean>(true);
  const [batchSendEmail, setBatchSendEmail] = useState<boolean>(true);
  const [applyPresetsToExisting, setApplyPresetsToExisting] = useState<boolean>(true);
  const [saveAsAccountDefault, setSaveAsAccountDefault] = useState<boolean>(true);

  // Batch ID Input, Separated Preview Rows & Progress
  const [rawIdsInput, setRawIdsInput] = useState<string>('');
  const [batchRows, setBatchRows] = useState<BatchOrderRow[]>([]);
  const [checkedBatchOrderIds, setCheckedBatchOrderIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  // Shipments Table Filters & Bulk Selection (Shopify-style)
  const [search, setSearch] = useState('');
  const [appmaxSyncFilter, setAppmaxSyncFilter] = useState<'ALL' | 'SYNCED' | 'PENDING'>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedShipmentIds, setSelectedShipmentIds] = useState<string[]>([]);
  const [busyShipmentId, setBusyShipmentId] = useState<string | null>(null);
  const [bulkTableBusy, setBulkTableBusy] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  // Account Credential Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [accountLabel, setAccountLabel] = useState('Appmax Principal');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [externalId, setExternalId] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [environment, setEnvironment] = useState<'production' | 'sandbox'>('production');
  const [defaultCountry, setDefaultCountry] = useState<CountryCode>('AR');
  const [defaultShippingModelId, setDefaultShippingModelId] = useState('sla-express-24-48');
  const [defaultProductId, setDefaultProductId] = useState('');
  const [defaultVariantLabel, setDefaultVariantLabel] = useState('');
  const [defaultPartnerHandoff, setDefaultPartnerHandoff] = useState(false);
  const [defaultAbsentRetry, setDefaultAbsentRetry] = useState(false);
  const [autoSendEmail, setAutoSendEmail] = useState(true);
  const [autoPushTracking, setAutoPushTracking] = useState(true);
  const [savingAccount, setSavingAccount] = useState(false);
  const [testingAccountId, setTestingAccountId] = useState<string | null>(null);
  const [deduping, setDeduping] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOriginUrl(window.location.origin);
    }
  }, []);

  const loadAccountsAndCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/appmax/accounts');
      const data = await res.json();
      if (res.ok) {
        const accList: AppmaxAccount[] = data.accounts || [];
        const smList: ShippingModel[] = data.shippingModels || [];
        const prodList: Product[] = data.products || [];
        setAccounts(accList);
        setShippingModels(smList);
        setProducts(prodList);
        if (accList.length === 0) {
          setShowCredentialsPanel(true);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAppmaxShipments = useCallback(async () => {
    setLoadingShipments(true);
    try {
      const params = new URLSearchParams();
      params.set('appmaxOnly', '1');
      if (selectedAccountId && selectedAccountId !== 'ALL') {
        params.set('appmaxAccountId', selectedAccountId);
      }
      if (appmaxSyncFilter !== 'ALL') {
        params.set('appmaxSyncStatus', appmaxSyncFilter);
      }
      if (statusFilter !== 'ALL') {
        params.set('status', statusFilter);
      }
      if (search.trim()) {
        params.set('search', search.trim());
      }
      const res = await fetch(`/api/admin/shipments?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setShipments(data.shipments || []);
        setSettings(data.settings || null);
      }
    } finally {
      setLoadingShipments(false);
    }
  }, [selectedAccountId, appmaxSyncFilter, statusFilter, search]);

  useEffect(() => {
    loadAccountsAndCatalog();
  }, [loadAccountsAndCatalog]);

  useEffect(() => {
    loadAppmaxShipments();
  }, [loadAppmaxShipments]);

  // Sync preset controls when switching selected Appmax store tab
  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null,
    [accounts, selectedAccountId]
  );

  useEffect(() => {
    setSelectedShipmentIds([]);
    const acc =
      selectedAccountId !== 'ALL'
        ? accounts.find((a) => a.id === selectedAccountId)
        : accounts[0];
    if (acc) {
      setPresetCountry(acc.defaultCountry || 'AR');
      setPresetShippingModelId(acc.defaultShippingModelId || 'sla-express-24-48');
      setPresetProductId(acc.defaultProductId || 'KEEP');
      setPresetVariantLabel(acc.defaultVariantLabel || '');
      setPresetPartnerHandoff(Boolean(acc.defaultPartnerHandoff));
      setPresetAbsentRetry(Boolean(acc.defaultAbsentRetry));
      setBatchSendEmail(Boolean(acc.autoSendEmail));
      setBatchPushTracking(Boolean(acc.autoPushTracking));
    }
  }, [selectedAccountId, accounts]);

  const parsedInputIds = useMemo(() => parseOrderIdsFromText(rawIdsInput), [rawIdsInput]);

  const chosenPresetProduct = useMemo(
    () => products.find((p) => p.id === presetProductId) || null,
    [products, presetProductId]
  );

  const accountLabelMap = useMemo(
    () =>
      new Map(
        accounts.map((a) => [
          a.id,
          a.merchantName && !a.accountLabel.toLowerCase().includes(a.merchantName.toLowerCase())
            ? `${a.accountLabel} (${a.merchantName})`
            : a.accountLabel
        ])
      ),
    [accounts]
  );

  const duplicateStoresSummary = useMemo(() => {
    const counts = new Map<string, { title: string; count: number }>();
    for (const acc of accounts) {
      const key = acc.merchantId
        ? `m:${acc.environment}:${acc.merchantId}`
        : `c:${acc.environment}:${acc.clientId.trim().toLowerCase()}`;
      const title = acc.merchantName
        ? `${acc.merchantName} (#${acc.merchantId})`
        : acc.accountLabel;
      const cur = counts.get(key);
      counts.set(key, { title, count: (cur?.count || 0) + 1 });
    }
    return Array.from(counts.values()).filter((x) => x.count > 1);
  }, [accounts]);

  // Metrics computed from Appmax shipments
  const appmaxMetrics = useMemo(() => {
    const total = shipments.length;
    const synced = shipments.filter((s) => s.appmaxSyncStatus === 'SYNCED').length;
    const pendingOrError = total - synced;
    const inTransit = shipments.filter(
      (s) => s.currentStatus !== 'DELIVERED' && s.currentStatus !== 'PREPARING'
    ).length;
    const delivered = shipments.filter((s) => s.currentStatus === 'DELIVERED').length;
    return { total, synced, pendingOrError, inTransit, delivered };
  }, [shipments]);

  const getPublicLink = (code: string) => {
    const cfg = settings?.publicBaseUrl?.trim() || '';
    const origin = typeof window !== 'undefined' ? window.location.origin : originUrl;
    const base =
      cfg === 'https://logirutas.com' && origin.includes('.vercel.app')
        ? origin
        : cfg || origin;
    return `${base.replace(/\/$/, '')}/track/${code}`;
  };

  // Chunked batch runner (15 orders per chunk so 70-500 orders run fast without Vercel timeouts)
  const runBatchOperation = async (previewOnly: boolean) => {
    if (accounts.length === 0) {
      setShowCredentialsPanel(true);
      toast('Conecte primeiro o Client ID e Secret da sua loja Appmax.', 'error');
      return;
    }

    const targetIds =
      !previewOnly && checkedBatchOrderIds.length > 0
        ? checkedBatchOrderIds
        : parsedInputIds;

    if (targetIds.length === 0) {
      toast('Cole os IDs de pedidos da Appmax ou carregue o arquivo CSV.', 'error');
      return;
    }

    if (!previewOnly && presetProductId === 'NEW' && !customProductNameEs.trim()) {
      toast('Digite o nome em espanhol do novo produto antes de processar.', 'error');
      return;
    }

    setBatchBusy(true);
    setBatchProgress({
      done: 0,
      total: targetIds.length,
      label: previewOnly
        ? 'Consultando e separando pedidos na API da Appmax...'
        : 'Gerando guias + links e enviando rastreios para a Appmax...'
    });

    const CHUNK_SIZE = 15;
    const accumulated: BatchOrderRow[] = [];
    let activeProdId = presetProductId;
    let totalSynced = 0;
    let totalCreated = 0;
    let totalLinked = 0;

    try {
      for (let offset = 0; offset < targetIds.length; offset += CHUNK_SIZE) {
        const slice = targetIds.slice(offset, offset + CHUNK_SIZE);
        const isFirstChunk = offset === 0;

        const res = await fetch('/api/admin/appmax/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderIds: slice.join(','),
            accountId: selectedAccountId,
            previewOnly,
            sendEmail: batchSendEmail,
            pushTracking: batchPushTracking,
            presets: {
              countryCode: presetCountry,
              shippingModelId: presetShippingModelId,
              productId: activeProdId,
              customProductNameEs:
                activeProdId === 'NEW' ? customProductNameEs.trim() : undefined,
              customProductImageUrl:
                activeProdId === 'NEW' ? customProductImageUrl.trim() : undefined,
              variantLabel: presetVariantLabel.trim(),
              partnerHandoffEnabled: presetPartnerHandoff,
              absentRetryEnabled: presetAbsentRetry,
              applyPresetsToExisting,
              saveAsAccountDefault: isFirstChunk && saveAsAccountDefault
            }
          })
        });

        const data = await res.json();
        if (!res.ok) {
          toast(data.error || 'Erro ao comunicar com a API da Appmax.', 'error');
          break;
        }

        // If first chunk created the inline global product, reuse its ID for all remaining chunks!
        if (data.createdProductId) {
          activeProdId = data.createdProductId;
          setPresetProductId(data.createdProductId);
          setCustomProductNameEs('');
          setCustomProductImageUrl('');
        }

        const chunkRows: BatchOrderRow[] = data.results || [];
        accumulated.push(...chunkRows);
        totalSynced += Number(data.syncedCount || 0);
        totalCreated += Number(data.importedCount || 0);
        totalLinked += Number(data.linkedCount || 0);

        setBatchRows([...accumulated]);
        setBatchProgress({
          done: Math.min(offset + slice.length, targetIds.length),
          total: targetIds.length,
          label: previewOnly
            ? 'Consultando e separando pedidos na API da Appmax...'
            : 'Gerando guias + links e enviando rastreios para a Appmax...'
        });
      }

      if (previewOnly) {
        const okIds = accumulated.filter((r) => r.ok).map((r) => r.orderId);
        setCheckedBatchOrderIds(okIds);
        toast(
          okIds.length > 0
            ? `${okIds.length} de ${accumulated.length} pedido(s) separados e prontos para processar!`
            : 'Nenhum pedido encontrado nas credenciais conectadas. Verifique a loja selecionada.',
          okIds.length > 0 ? 'success' : 'error'
        );
      } else {
        await Promise.all([loadAccountsAndCatalog(), loadAppmaxShipments()]);
        toast(
          `Lote concluído! ${totalSynced} rastreio(s) gravado(s) na Appmax (${totalCreated} guia(s) nova(s), ${totalLinked} vinculada(s)).`,
          'success'
        );
      }
    } finally {
      setBatchBusy(false);
      setBatchProgress(null);
    }
  };

  const handleDownloadProcessedBatchCsv = () => {
    const ready = batchRows.filter(
      (r) => r.ok && (r.trackingCode || r.preview?.existingTrackingCode)
    );
    if (ready.length === 0) {
      toast('Processe os pedidos primeiro para baixar o CSV preenchido.', 'error');
      return;
    }
    const lines = [
      '"ID do Pedido","Código de Rastreamento"',
      ...ready.map(
        (r) => `"${r.orderId}","${r.trackingCode || r.preview?.existingTrackingCode || ''}"`
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `appmax_rastreios_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`CSV com ${ready.length} pedido(s) baixado!`, 'success');
  };

  // Table Row Actions (identical to Shopify dashboard)
  const handleCopyLink = async (code: string) => {
    await navigator.clipboard.writeText(getPublicLink(code));
    toast(`Link da guia ${code} copiado!`, 'info');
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
    toast('Mensagem em espanhol com link copiada!', 'info');
  };

  const handleQuickToggleOption = async (
    s: Shipment,
    field: 'partnerHandoffEnabled' | 'absentRetryEnabled'
  ) => {
    setBusyShipmentId(s.id);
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
          } ${nextVal ? 'ATIVADO' : 'DESATIVADO'}.`,
          'info'
        );
        loadAppmaxShipments();
      }
    } finally {
      setBusyShipmentId(null);
    }
  };

  const handleAdvanceStatus = async (s: Shipment) => {
    const nextSt = STATUS_METADATA[s.currentStatus]?.nextLogicalStatus;
    if (!nextSt) return;
    setBusyShipmentId(s.id);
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
        loadAppmaxShipments();
      }
    } finally {
      setBusyShipmentId(null);
    }
  };

  const handlePushSingleAppmax = async (s: Shipment) => {
    setBusyShipmentId(s.id);
    try {
      const res = await fetch(`/api/admin/shipments/${s.id}/push-appmax`, {
        method: 'POST'
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Falha ao enviar rastreio para a Appmax.', 'error');
      } else {
        toast(`Código ${s.trackingCode} gravado no pedido #${data.orderId} na Appmax!`, 'success');
      }
      loadAppmaxShipments();
    } finally {
      setBusyShipmentId(null);
    }
  };

  const handleBulkApplyPresetsToTable = async () => {
    if (selectedShipmentIds.length === 0) {
      toast('Selecione pedidos na tabela abaixo primeiro.', 'error');
      return;
    }
    if (presetProductId === 'NEW' && !customProductNameEs.trim()) {
      toast('Informe o nome em espanhol do novo produto.', 'error');
      return;
    }
    setBulkTableBusy(true);
    try {
      const payload: Record<string, unknown> = {
        appmaxAccountId: selectedAccountId,
        targetScope: 'SELECTED',
        shipmentIds: selectedShipmentIds,
        saveAsAppmaxDefault: saveAsAccountDefault,
        productId: presetProductId === 'NEW' ? 'KEEP' : presetProductId,
        shippingModelId: presetShippingModelId,
        partnerHandoffEnabled: presetPartnerHandoff,
        absentRetryEnabled: presetAbsentRetry
      };
      if (presetProductId === 'NEW') {
        payload.customProductNameEs = customProductNameEs.trim();
        payload.customProductImageUrl = customProductImageUrl.trim();
      }
      if (presetVariantLabel.trim() || presetProductId !== 'KEEP') {
        payload.variantLabel = presetVariantLabel.trim();
      }

      const res = await fetch('/api/admin/shipments/bulk-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao atualizar guias selecionadas.', 'error');
        return;
      }
      toast(`${data.updatedCount} guia(s) atualizada(s) com o produto e modelo escolhidos!`, 'success');
      await Promise.all([loadAccountsAndCatalog(), loadAppmaxShipments()]);
    } finally {
      setBulkTableBusy(false);
    }
  };

  const handleBulkPushTableToAppmax = async () => {
    if (selectedShipmentIds.length === 0) return;
    setBulkTableBusy(true);
    try {
      const res = await fetch('/api/admin/appmax/bulk-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shipmentIds: selectedShipmentIds,
          accountId: selectedAccountId
        })
      });
      const data = await res.json();
      if (res.ok) {
        toast(
          `${data.synced} guia(s) sincronizada(s) na Appmax${
            data.failed > 0 ? ` (${data.failed} falha(s))` : ''
          }!`,
          data.synced > 0 ? 'success' : 'error'
        );
        if (data.failed === 0) setSelectedShipmentIds([]);
        loadAppmaxShipments();
      } else {
        toast(data.error || 'Erro ao sincronizar lote.', 'error');
      }
    } finally {
      setBulkTableBusy(false);
    }
  };

  // Account Credential Management Handlers
  const resetAccountForm = () => {
    setEditingId(null);
    setAccountLabel('Appmax Principal');
    setClientId('');
    setClientSecret('');
    setExternalId('');
    setWebhookSecret('');
    setEnvironment('production');
    setDefaultCountry('AR');
    setDefaultShippingModelId(shippingModels[0]?.id || 'sla-express-24-48');
    setDefaultProductId('');
    setDefaultVariantLabel('');
    setDefaultPartnerHandoff(false);
    setDefaultAbsentRetry(false);
    setAutoSendEmail(true);
    setAutoPushTracking(true);
  };

  const handleEditAccount = (acc: AppmaxAccount) => {
    setShowCredentialsPanel(true);
    setEditingId(acc.id);
    setAccountLabel(acc.accountLabel);
    setClientId(acc.clientId);
    setClientSecret('');
    setExternalId(acc.externalId || '');
    setWebhookSecret(acc.webhookSecret || '');
    setEnvironment(acc.environment);
    setDefaultCountry(acc.defaultCountry);
    setDefaultShippingModelId(acc.defaultShippingModelId || 'sla-express-24-48');
    setDefaultProductId(acc.defaultProductId || '');
    setDefaultVariantLabel(acc.defaultVariantLabel || '');
    setDefaultPartnerHandoff(acc.defaultPartnerHandoff);
    setDefaultAbsentRetry(acc.defaultAbsentRetry);
    setAutoSendEmail(acc.autoSendEmail);
    setAutoPushTracking(acc.autoPushTracking);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || (!editingId && !clientSecret.trim())) {
      toast('Preencha o Client ID e o Secret da loja Appmax.', 'error');
      return;
    }
    setSavingAccount(true);
    try {
      const url = editingId
        ? `/api/admin/appmax/accounts/${editingId}`
        : '/api/admin/appmax/accounts';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountLabel,
          clientId,
          clientSecret: clientSecret || undefined,
          externalId,
          webhookSecret,
          environment,
          defaultCountry,
          defaultShippingModelId,
          defaultProductId: defaultProductId || null,
          defaultVariantLabel: defaultVariantLabel || null,
          defaultPartnerHandoff,
          defaultAbsentRetry,
          autoSendEmail,
          autoPushTracking
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao salvar conta Appmax.', 'error');
        return;
      }
      toast(
        data.message ||
          (editingId ? 'Loja Appmax atualizada!' : 'Loja Appmax conectada com sucesso!'),
        data.mergedDuplicate ? 'info' : 'success'
      );
      resetAccountForm();
      await loadAccountsAndCatalog();
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeduplicateAccounts = async () => {
    setDeduping(true);
    try {
      const res = await fetch('/api/admin/appmax/deduplicate', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao verificar lojas duplicadas.', 'error');
        return;
      }
      setSelectedAccountId('ALL');
      await Promise.all([loadAccountsAndCatalog(), loadAppmaxShipments()]);
      if (data.removedCount > 0) {
        toast(
          `${data.removedCount} conexão(ões) repetida(s) unificada(s)! Agora você tem ${data.remainingCount} loja(s) única(s) limpa(s).`,
          'success'
        );
      } else {
        toast(
          `Tudo limpo! Nenhuma loja duplicada — todas as ${data.remainingCount} conexão(ões) são de lojas diferentes na Appmax.`,
          'success'
        );
      }
    } finally {
      setDeduping(false);
    }
  };

  const handleTestAccount = async (acc: AppmaxAccount) => {
    setTestingAccountId(acc.id);
    try {
      const res = await fetch(`/api/admin/appmax/accounts/${acc.id}/test`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        toast(data.apiMessage || 'Conexão OAuth2 validada!', 'success');
        await loadAccountsAndCatalog();
      } else {
        toast(data.error || data.apiMessage || 'Falha na autenticação.', 'error');
      }
    } finally {
      setTestingAccountId(null);
    }
  };

  const handleDeleteAccount = async (acc: AppmaxAccount) => {
    if (!confirm(`Remover a loja Appmax "${acc.accountLabel}"?`)) return;
    await fetch(`/api/admin/appmax/accounts/${acc.id}`, { method: 'DELETE' });
    toast('Integração removida.', 'info');
    if (selectedAccountId === acc.id) setSelectedAccountId('ALL');
    loadAccountsAndCatalog();
  };

  const copyText = (val: string, label: string) => {
    navigator.clipboard.writeText(val);
    toast(`${label} copiado!`, 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header + Store Tabs (mirrors Shopify Dashboard) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
              Painel de Pedidos &amp; Guias Appmax
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              {accounts.length} loja(s) Appmax conectada(s)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Processe lotes de IDs/CSV da Appmax, separe pedido por pedido, defina produto e modelo de entrega, gere guias + links e libere seu saque via API.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 text-xs font-medium cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Exportar CSV Appmax
          </button>

          <button
            type="button"
            onClick={() => setShowCredentialsPanel((v) => !v)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white px-3 text-xs font-semibold cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            {showCredentialsPanel
              ? 'Ocultar Credenciais API'
              : 'Conectar / Gerenciar Lojas Appmax'}
          </button>
        </div>
      </div>

      {/* Automatic Duplicate Store Warning Banner */}
      {duplicateStoresSummary.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <div className="text-xs text-amber-950">
              <p className="font-bold">
                Detectamos loja(s) repetida(s) conectadas mais de uma vez:{' '}
                {duplicateStoresSummary.map((d) => `${d.title} (${d.count}x)`).join(', ')}
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Clique ao lado para unificar automaticamente sem perder nenhum pedido ou configuração.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deduping}
            onClick={handleDeduplicateAccounts}
            className="h-8 px-3.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
          >
            {deduping ? 'Unificando...' : 'Unificar Lojas Duplicadas Agora'}
          </button>
        </div>
      )}

      {/* Store Selector Bar */}
      {accounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1.5">
          <button
            type="button"
            onClick={() => setSelectedAccountId('ALL')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              selectedAccountId === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Todas as Lojas Appmax ({accounts.length})
          </button>
          {accounts.map((acc) => {
            const officialSub =
              acc.merchantName &&
              !acc.accountLabel.toLowerCase().includes(acc.merchantName.toLowerCase())
                ? ` • Real: ${acc.merchantName}`
                : acc.merchantId && !acc.accountLabel.includes(String(acc.merchantId))
                  ? ` (#${acc.merchantId})`
                  : '';
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => setSelectedAccountId(acc.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  selectedAccountId === acc.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {acc.accountLabel}
                {officialSub}
              </button>
            );
          })}
        </div>
      )}

      {/* Collapsible Credentials & Webhook Drawer */}
      {showCredentialsPanel && (
        <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-4 shadow-2xs">
          <form onSubmit={handleSaveAccount} className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-slate-900" />
                <h2 className="font-semibold text-sm text-slate-900">
                  {editingId
                    ? 'Editar Credencial da Loja Appmax'
                    : 'Adicionar Credencial de Loja Appmax (Menu API → Usar loja existente)'}
                </h2>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetAccountForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nome da Loja (ou deixe padrão p/ auto-detectar)
                </label>
                <input
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  placeholder="Ex: Minha loja / Presentye"
                  className="w-full h-9 rounded-md border border-slate-200 px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Client ID *
                </label>
                <input
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="Client ID da loja na Appmax"
                  required
                  className="w-full h-9 rounded-md border border-slate-200 px-3 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Client Secret {editingId ? '(vazio = manter)' : '*'}
                </label>
                <input
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={editingId ? '••••••••' : 'Client Secret da loja'}
                  required={!editingId}
                  className="w-full h-9 rounded-md border border-slate-200 px-3 text-xs font-mono"
                />
              </div>
              <div className="flex items-end gap-2">
                <select
                  value={environment}
                  onChange={(e) =>
                    setEnvironment(e.target.value === 'sandbox' ? 'sandbox' : 'production')
                  }
                  className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs"
                >
                  <option value="production">Produção</option>
                  <option value="sandbox">Sandbox</option>
                </select>
                <button
                  type="submit"
                  disabled={savingAccount}
                  className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {savingAccount ? 'Salvando...' : editingId ? 'Atualizar' : 'Salvar Loja'}
                </button>
              </div>
            </div>
          </form>

          {accounts.length > 0 && (
            <div className="border-t border-slate-100 pt-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Lojas Conectadas ({accounts.length}) — Identidade Oficial Verificada na Appmax
                </p>
                <button
                  type="button"
                  disabled={deduping}
                  onClick={handleDeduplicateAccounts}
                  className="h-7 inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${deduping ? 'animate-spin' : ''}`} />
                  {deduping ? 'Verificando...' : 'Verificar & Limpar Lojas Duplicadas'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {accounts.map((acc) => {
                  const whUrl = `${originUrl}/api/webhooks/appmax/${acc.id}`;
                  return (
                    <div
                      key={acc.id}
                      className="rounded-md border border-slate-200 p-3 flex flex-col justify-between gap-2 bg-slate-50/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {acc.accountLabel}
                          </p>
                          {acc.merchantName || acc.merchantId ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                              <ShieldCheck className="w-3 h-3" />
                              Loja Real na Appmax: {acc.merchantName || 'Identificada'}
                              {acc.merchantId ? ` (ID #${acc.merchantId})` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              Clique em &ldquo;Testar&rdquo; para revelar o nome oficial na Appmax
                            </span>
                          )}
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            Client ID: {acc.clientId}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={testingAccountId === acc.id}
                            onClick={() => handleTestAccount(acc)}
                            className="h-7 px-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-800 cursor-pointer"
                          >
                            {testingAccountId === acc.id ? '...' : 'Testar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditAccount(acc)}
                            className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(acc)}
                            className="h-7 px-2 rounded border border-rose-200 bg-white hover:bg-rose-50 text-[11px] text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          readOnly
                          value={whUrl}
                          className="flex-1 h-7 rounded border border-slate-200 bg-white px-2 text-[10px] font-mono text-slate-600"
                        />
                        <button
                          type="button"
                          onClick={() => copyText(whUrl, 'URL do Webhook')}
                          className="h-7 px-2 rounded bg-slate-800 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          Webhook
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Metrics Row (Shopify Dashboard style) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] text-slate-500 font-medium">Total Guias Appmax</p>
          <p className="text-xl font-bold text-slate-900 mt-0.5">{appmaxMetrics.total}</p>
        </div>
        <div className="bg-white border border-emerald-200 rounded-lg p-3.5">
          <p className="text-[11px] text-emerald-700 font-medium">Sincronizadas na Appmax ✓</p>
          <p className="text-xl font-bold text-emerald-800 mt-0.5">{appmaxMetrics.synced}</p>
        </div>
        <div className="bg-white border border-amber-200 rounded-lg p-3.5">
          <p className="text-[11px] text-amber-700 font-medium">Pendentes / Erro Appmax</p>
          <p className="text-xl font-bold text-amber-800 mt-0.5">{appmaxMetrics.pendingOrError}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] text-slate-500 font-medium">Em Trânsito / Rota</p>
          <p className="text-xl font-bold text-slate-900 mt-0.5">{appmaxMetrics.inTransit}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] text-slate-500 font-medium">Entregues</p>
          <p className="text-xl font-bold text-slate-900 mt-0.5">{appmaxMetrics.delivered}</p>
        </div>
      </div>

      {/* MAIN WORKBENCH: Presets + Batch ID Processor (Separates Order by Order) */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-400" />
              Processamento Manual em Lote por ID / CSV — Predefinições + Geração de Guias &amp; Liberação Appmax
            </h2>
            <p className="text-[11px] text-slate-300 mt-0.5">
              1º Escolha o Produto e o Modelo de Entrega • 2º Cole os IDs (ou suba o CSV da Appmax) • 3º Separe na prévia ou processe tudo direto para gerar guias + links e liberar o saque.
            </p>
          </div>
          {parsedInputIds.length > 0 && (
            <span className="inline-flex items-center rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 text-xs font-bold text-emerald-300 shrink-0">
              {parsedInputIds.length} pedido(s) detectado(s)
            </span>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* STEP A: Default Product & Delivery Redefinition Controls */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                1. Configurações Padrão das Guias (Produto, País &amp; Redefinição de Entrega)
              </span>
              {selectedAccount && (
                <span className="text-[11px] text-slate-500">
                  Escopo atual:{' '}
                  <strong className="text-slate-800">
                    {selectedAccountId === 'ALL'
                      ? 'Todas as Lojas Conectadas'
                      : selectedAccount.accountLabel}
                  </strong>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              {/* Product Picker + Inline Create */}
              <div className="lg:col-span-5 space-y-2">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Produto exibido no rastreio do cliente
                </label>
                <div className="flex items-center gap-2">
                  {chosenPresetProduct?.imageUrl ? (
                    <img
                      src={chosenPresetProduct.imageUrl}
                      alt=""
                      className="w-9 h-9 rounded border border-slate-200 object-cover bg-white shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
                      <Package className="w-4 h-4" />
                    </div>
                  )}
                  <select
                    value={presetProductId}
                    onChange={(e) => {
                      setPresetProductId(e.target.value);
                      const p = products.find((x) => x.id === e.target.value);
                      if (p) setPresetVariantLabel(p.variants[0] || '');
                    }}
                    className="flex-1 h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="KEEP">Usar produto padrão / original do pedido</option>
                    <option value="NEW">+ Criar novo produto agora (nome + foto)</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {!p.shopifyStoreId || !p.shopifyProductId
                          ? `[Global] ${p.nameEs}`
                          : p.shopifyStoreLabel
                            ? `[${p.shopifyStoreLabel}] ${p.nameEs}`
                            : p.nameEs}
                      </option>
                    ))}
                  </select>
                </div>

                {presetProductId === 'NEW' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={customProductNameEs}
                      onChange={(e) => setCustomProductNameEs(e.target.value)}
                      placeholder="Nome do produto em Espanhol *"
                      className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                    />
                    <input
                      value={customProductImageUrl}
                      onChange={(e) => setCustomProductImageUrl(e.target.value)}
                      placeholder="URL da foto do produto (opcional)"
                      className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                    />
                  </div>
                )}

                {presetProductId !== 'KEEP' && (
                  <input
                    value={presetVariantLabel}
                    onChange={(e) => setPresetVariantLabel(e.target.value)}
                    placeholder="Variante / Modelo (opcional, ex: Kit Completo)"
                    className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                )}
              </div>

              {/* Country + Shipping Model */}
              <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    País da Guia (Prefixo)
                  </label>
                  <select
                    value={presetCountry}
                    onChange={(e) => setPresetCountry(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    {COUNTRY_LIST.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.namePt} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Modelo de Frete / Prazo
                  </label>
                  <select
                    value={presetShippingModelId}
                    onChange={(e) => setPresetShippingModelId(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    {shippingModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.namePt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Delivery Redefinitions (Parceira +24h & 3 Tentativas +5d) */}
              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Redefinição de Entrega
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPresetPartnerHandoff((v) => !v)}
                    className={`h-9 px-3 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      presetPartnerHandoff
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Parceira +24h: {presetPartnerHandoff ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPresetAbsentRetry((v) => !v)}
                    className={`h-9 px-3 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      presetAbsentRetry
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    3 Tentativas +5d: {presetAbsentRetry ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 border-t border-slate-200/80 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 font-semibold text-emerald-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchPushTracking}
                  onChange={(e) => setBatchPushTracking(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <Send className="w-3.5 h-3.5 text-emerald-700" />
                <span>Gravar rastreio direto na Appmax via API (liberar saque)</span>
              </label>

              <label className="inline-flex items-center gap-2 font-semibold text-blue-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchSendEmail}
                  onChange={(e) => setBatchSendEmail(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <Mail className="w-3.5 h-3.5 text-blue-700" />
                <span>Disparar e-mail c/ guia + link ao cliente</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyPresetsToExisting}
                  onChange={(e) => setApplyPresetsToExisting(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Aplicar produto/frete também se o pedido já existir no painel</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAsAccountDefault}
                  onChange={(e) => setSaveAsAccountDefault(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Salvar como predefinição padrão desta loja Appmax</span>
              </label>
            </div>
          </div>

          {/* STEP B: Paste IDs / Upload CSV + Execute */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                2. Cole os IDs dos Pedidos Pendentes ou Suba o CSV da Appmax
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {rawIdsInput.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawIdsInput('');
                      setBatchRows([]);
                      setCheckedBatchOrderIds([]);
                    }}
                    className="h-8 px-2.5 rounded-md border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Limpar Lista
                  </button>
                )}
                <label className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-blue-700" />
                  Subir CSV de Pendentes da Appmax
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const text = await file.text();
                      const ids = parseOrderIdsFromText(text);
                      if (ids.length === 0) {
                        toast('Nenhum ID numérico encontrado neste arquivo.', 'error');
                      } else {
                        setRawIdsInput(ids.join('\n'));
                        setBatchRows([]);
                        setCheckedBatchOrderIds([]);
                        toast(
                          `${ids.length} pedido(s) carregado(s)! Clique em "1. Puxar & Separar Pedidos" ou "2. Processar Lote Completo".`,
                          'success'
                        );
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={4}
              value={rawIdsInput}
              onChange={(e) => setRawIdsInput(e.target.value)}
              placeholder={`Cole aqui sua lista ou CSV da Appmax (ex: os 72 pedidos):\n"ID do Pedido","Código de Rastreamento"\n137661957\n137661814\n137661750...`}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
            />

            {/* Live Progress Bar for 70+ Orders */}
            {batchProgress && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                  <span>{batchProgress.label}</span>
                  <span>
                    {batchProgress.done} / {batchProgress.total} (
                    {Math.round((batchProgress.done / Math.max(1, batchProgress.total)) * 100)}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-blue-200 overflow-hidden">
                  <div
                    className="h-full bg-blue-700 transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (batchProgress.done / Math.max(1, batchProgress.total)) * 100
                      )}%`
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={batchBusy || parsedInputIds.length === 0}
                  onClick={() => runBatchOperation(true)}
                  className="h-10 inline-flex items-center gap-2 rounded-md border border-slate-800 bg-white hover:bg-slate-50 text-slate-900 px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <DownloadCloud className="w-4 h-4 text-blue-700" />
                  1. Puxar &amp; Separar Pedidos por ID ({parsedInputIds.length || 0})
                </button>

                <button
                  type="button"
                  disabled={batchBusy || parsedInputIds.length === 0}
                  onClick={() => runBatchOperation(false)}
                  className="h-10 inline-flex items-center gap-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-5 text-xs font-bold cursor-pointer disabled:opacity-50 shadow-2xs"
                >
                  <RefreshCw className={`w-4 h-4 ${batchBusy ? 'animate-spin' : ''}`} />
                  2. Processar{' '}
                  {checkedBatchOrderIds.length > 0
                    ? `${checkedBatchOrderIds.length} Pedido(s) Selecionado(s)`
                    : `Lote (${parsedInputIds.length || 0})`}
                  : Gerar Guia + Link &amp; Liberar na Appmax
                </button>
              </div>

              {batchRows.some(
                (r) => r.ok && (r.trackingCode || r.preview?.existingTrackingCode)
              ) && (
                <button
                  type="button"
                  onClick={handleDownloadProcessedBatchCsv}
                  className="h-9 inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 text-xs font-semibold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Baixar CSV Preenchido deste Lote
                </button>
              )}
            </div>
          </div>

          {/* STEP C: Separated Order-by-Order Interactive Table (Preview & Execution Results) */}
          {batchRows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={
                      batchRows.filter((r) => r.ok).length > 0 &&
                      checkedBatchOrderIds.length === batchRows.filter((r) => r.ok).length
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setCheckedBatchOrderIds(batchRows.filter((r) => r.ok).map((r) => r.orderId));
                      } else {
                        setCheckedBatchOrderIds([]);
                      }
                    }}
                    className="rounded border-slate-300"
                  />
                  <span className="font-bold text-slate-900">
                    Pedidos Separados ({batchRows.filter((r) => r.ok).length} encontrados de{' '}
                    {batchRows.length})
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {checkedBatchOrderIds.length} marcado(s) para processar
                </span>
              </div>

              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                {batchRows.map((r) => {
                  const code = r.trackingCode || r.preview?.existingTrackingCode || null;
                  return (
                    <div
                      key={r.orderId}
                      className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50/70"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!r.ok}
                          checked={checkedBatchOrderIds.includes(r.orderId)}
                          onChange={() =>
                            setCheckedBatchOrderIds((prev) =>
                              prev.includes(r.orderId)
                                ? prev.filter((x) => x !== r.orderId)
                                : [...prev, r.orderId]
                            )
                          }
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-slate-900">#{r.orderId}</span>
                            {r.matchedStoreLabel && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                {r.matchedStoreLabel}
                              </span>
                            )}
                            {r.preview?.status && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-800">
                                {r.preview.status}
                              </span>
                            )}
                          </div>

                          {r.ok && r.preview ? (
                            <p className="text-[11px] text-slate-600 truncate mt-0.5">
                              <strong>{r.preview.customerName}</strong> • {r.preview.customerEmail}
                              {r.preview.customerDocument ? ` • Doc: ${r.preview.customerDocument}` : ''}
                            </p>
                          ) : !r.ok ? (
                            <p className="text-[11px] text-rose-600 mt-0.5">{r.error}</p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                        {r.ok && r.trackingCode ? (
                          <>
                            <a
                              href={getPublicLink(r.trackingCode)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono font-bold text-slate-900 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded"
                            >
                              {r.trackingCode}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopyLink(r.trackingCode!)}
                              className="px-2 py-0.5 rounded border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Copiar Link
                            </button>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                r.appmaxSynced
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {r.appmaxSynced
                                ? '✓ Appmax Liberado'
                                : r.error
                                  ? `Erro: ${r.error}`
                                  : 'Salvo Local'}
                            </span>
                          </>
                        ) : r.ok && code ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                            Guia existente ({r.preview?.matchReason || 'Painel'}): {code}
                          </span>
                        ) : r.ok ? (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                            Nova guia {presetCountry}... será gerada
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* DEDICATED APPMAX SHIPMENTS TABLE (Order by Order — Identical to Shopify Table) */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Guias Geradas &amp; Vinculadas da Appmax ({shipments.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Gerencie cada pedido individualmente, copie links de rastreio, ative Parceira +24h / 3 Tentativas ou edite produtos em massa.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar #ID Appmax, guia, nome, CPF..."
                className="h-8 pl-8 pr-3 rounded-md border border-slate-200 text-xs w-60"
              />
            </div>

            <select
              value={appmaxSyncFilter}
              onChange={(e) =>
                setAppmaxSyncFilter(e.target.value as 'ALL' | 'SYNCED' | 'PENDING')
              }
              className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="ALL">Appmax: Todos</option>
              <option value="SYNCED">✓ Sincronizados na Appmax</option>
              <option value="PENDING">Pendentes / Erro Appmax</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="ALL">Etapa: Todas</option>
              {ALL_STATUSES.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.shortPt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Bulk Action Bar when rows are checked */}
        {selectedShipmentIds.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold">
              {selectedShipmentIds.length} pedido(s) selecionado(s)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkTableBusy}
                onClick={handleBulkApplyPresetsToTable}
                className="h-7 px-3 rounded bg-white text-slate-900 font-semibold hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Aplicar Produto &amp; Entrega Configurados Acima
              </button>
              <button
                type="button"
                disabled={bulkTableBusy}
                onClick={handleBulkPushTableToAppmax}
                className="h-7 px-3 rounded bg-emerald-500 text-slate-950 font-bold hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
              >
                Reenviar Rastreio p/ Appmax API
              </button>
              <button
                type="button"
                onClick={() => setSelectedShipmentIds([])}
                className="h-7 px-2 text-slate-300 hover:text-white cursor-pointer"
              >
                Desmarcar
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    checked={
                      shipments.length > 0 && selectedShipmentIds.length === shipments.length
                    }
                    onChange={(e) =>
                      setSelectedShipmentIds(
                        e.target.checked ? shipments.map((s) => s.id) : []
                      )
                    }
                    className="rounded border-slate-300"
                  />
                </th>
                <th className="py-2.5 px-3">Guia / Pedido Appmax</th>
                <th className="py-2.5 px-3">Cliente</th>
                <th className="py-2.5 px-3">Produto</th>
                <th className="py-2.5 px-3">Entrega &amp; Redefinições</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-4 text-right">Ações &amp; Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading || loadingShipments ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Carregando pedidos Appmax...
                  </td>
                </tr>
              ) : shipments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Nenhum pedido Appmax processado neste filtro ainda. Cole os IDs acima e clique em{' '}
                    <strong>2. Processar Lote</strong> para gerar todas as guias e liberar o saque.
                  </td>
                </tr>
              ) : (
                shipments.map((s) => {
                  const firstItem = s.items?.[0];
                  const nextSt = STATUS_METADATA[s.currentStatus]?.nextLogicalStatus;
                  const storeName = s.appmaxAccountId
                    ? accountLabelMap.get(s.appmaxAccountId)
                    : null;

                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          checked={selectedShipmentIds.includes(s.id)}
                          onChange={() =>
                            setSelectedShipmentIds((prev) =>
                              prev.includes(s.id)
                                ? prev.filter((x) => x !== s.id)
                                : [...prev, s.id]
                            )
                          }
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
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-slate-700">
                            Appmax #{s.gatewayOrderId || '—'}
                          </span>
                          {storeName && (
                            <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 rounded">
                              {storeName}
                            </span>
                          )}
                          <span>·</span>
                          <span>{formatDateTimePt(s.createdAt).slice(0, 10)}</span>
                          {s.appmaxSyncStatus === 'SYNCED' ? (
                            <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 rounded">
                              ✓ Liberado Appmax
                            </span>
                          ) : s.appmaxSyncStatus === 'ERROR' ? (
                            <span
                              title={s.appmaxSyncError || 'Erro na API Appmax'}
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 rounded cursor-help"
                            >
                              <AlertCircle className="w-2.5 h-2.5" />
                              Erro Appmax
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 rounded">
                              Pendente Appmax
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-middle">
                        <p className="font-medium text-slate-900 truncate max-w-[190px]">
                          {s.customerName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate max-w-[190px]">
                          {s.customerEmail}
                        </p>
                        {s.customerDocument && (
                          <p className="text-[10px] font-mono text-slate-400">
                            Doc: {s.customerDocument}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3 align-middle">
                        {firstItem ? (
                          <div className="flex items-center gap-2 max-w-[210px]">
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
                            disabled={busyShipmentId === s.id}
                            onClick={() => handleQuickToggleOption(s, 'partnerHandoffEnabled')}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                              s.partnerHandoffEnabled
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-700'
                            }`}
                          >
                            Parceira +24h: {s.partnerHandoffEnabled ? 'ON' : 'OFF'}
                          </button>
                          <button
                            type="button"
                            disabled={busyShipmentId === s.id}
                            onClick={() => handleQuickToggleOption(s, 'absentRetryEnabled')}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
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
                          {s.gatewayOrderId && s.appmaxSyncStatus !== 'SYNCED' && (
                            <button
                              type="button"
                              disabled={busyShipmentId === s.id}
                              onClick={() => handlePushSingleAppmax(s)}
                              className="h-7 inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold px-2 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3 h-3" />
                              Liberar Appmax
                            </button>
                          )}

                          {nextSt && (
                            <button
                              type="button"
                              disabled={busyShipmentId === s.id}
                              onClick={() => handleAdvanceStatus(s)}
                              title={`Avançar para: ${STATUS_METADATA[nextSt].shortPt}`}
                              className="h-7 inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium px-2 cursor-pointer disabled:opacity-50"
                            >
                              <span>Avançar</span>
                              <ChevronRight className="w-3 h-3 text-slate-400" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCopyLink(s.trackingCode)}
                            title="Copiar link de rastreio"
                            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          <a
                            href={getPublicLink(s.trackingCode)}
                            target="_blank"
                            rel="noreferrer"
                            title="Abrir página pública do rastreio"
                            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>

                          <button
                            type="button"
                            onClick={() => handleCopySpanishMessage(s)}
                            title="Copiar notificação em espanhol"
                            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>

                          <Link
                            href={`/admin/rastreios/${s.id}`}
                            className="h-7 inline-flex items-center rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium px-2"
                          >
                            Gerenciar
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showExportModal && (
        <AppmaxCsvExportModal
          open={showExportModal}
          onClose={() => setShowExportModal(false)}
          shopifyStoreId="ALL"
          storeLabel="Geral — Todas as Lojas"
          selectedIds={selectedShipmentIds}
        />
      )}
    </div>
  );
}
