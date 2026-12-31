'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Plug,
  Copy,
  RefreshCw,
  Trash2,
  Edit3,
  DownloadCloud,
  Send,
  ShieldCheck,
  Upload,
  Package,
  Search,
  ExternalLink,
  ChevronRight,
  AlertCircle,
  FileSpreadsheet,
  Settings2,
  Calendar,
  FileCheck2,
  Sparkles
} from 'lucide-react';
import {
  AppmaxAccount,
  PortalSettings,
  Product,
  Shipment,
  ShippingModel
} from '@/lib/types';
import { COUNTRY_LIST } from '@/lib/constants/countries';
import { ALL_STATUSES, STATUS_METADATA } from '@/lib/constants/statuses';
import { extractOrderDateHintsFromText, formatDateTimePt } from '@/lib/utils/dates';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { AppmaxCsvExportModal } from '@/components/admin/AppmaxCsvExportModal';
import { AppmaxRestoreProductsModal } from '@/components/admin/AppmaxRestoreProductsModal';
import { BulkOrderEditorPanel } from '@/components/admin/BulkOrderEditorPanel';

interface BatchOrderRow {
  orderId: string;
  ok: boolean;
  foundInApi?: boolean;
  offlineFallback?: boolean;
  matchedAccountId?: string;
  matchedStoreLabel?: string;
  shipmentId?: string;
  created?: boolean;
  linkedExisting?: boolean;
  trackingCode?: string;
  customerName?: string;
  customerEmail?: string;
  customerDocument?: string | null;
  emailSent?: boolean;
  appmaxSynced?: boolean;
  error?: string;
  preview?: {
    orderId: string;
    status: string;
    orderCreatedAt?: string | null;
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

function parseOrderLinesPreservingDuplicates(raw: string): string[] {
  return raw
    .split(/[\s,;|\n"']+/)
    .map((s) => s.trim().replace(/^#/, ''))
    .filter((s) => /^\d{5,15}$/.test(s));
}

interface ExistingPanelEntry {
  trackingCode: string;
  customerName: string;
  customerEmail: string;
  customerDocument: string;
  productsSummary?: string;
  currentStatus?: string;
  orderCreatedAt?: string;
  appmaxSynced: boolean;
}

export default function AdminAppmaxPage() {
  const { toast } = useToast();

  const [accounts, setAccounts] = useState<AppmaxAccount[]>([]);
  const [shippingModels, setShippingModels] = useState<ShippingModel[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [settings, setSettings] = useState<PortalSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingShipments, setLoadingShipments] = useState(true);
  const [originUrl, setOriginUrl] = useState('https://www.logirutas.com');

  // Store Filter & Connections Drawer
  const [selectedAccountId, setSelectedAccountId] = useState<string>('ALL');
  const [showCredentialsPanel, setShowCredentialsPanel] = useState(false);

  // Simple, clean Batch Presets
  const [presetCountry, setPresetCountry] = useState<string>('AR');
  const [presetShippingModelId, setPresetShippingModelId] = useState<string>('sla-express-24-48');
  const [presetProductId, setPresetProductId] = useState<string>('KEEP');
  const [customProductNameEs, setCustomProductNameEs] = useState<string>('');
  const [customProductImageUrl, setCustomProductImageUrl] = useState<string>('');
  const [presetVariantLabel, setPresetVariantLabel] = useState<string>('');
  const [presetPartnerHandoff, setPresetPartnerHandoff] = useState<boolean>(false);
  const [presetAbsentRetry, setPresetAbsentRetry] = useState<boolean>(false);
  const [batchSendEmail, setBatchSendEmail] = useState<boolean>(true);

  // Batch Output & CSV Format / Sort Controls
  const [batchCol1, setBatchCol1] = useState<'ORDER_ID' | 'EMAIL' | 'CPF'>('ORDER_ID');
  const [batchDeliveryFormat, setBatchDeliveryFormat] = useState<
    'CODE' | 'LINK' | 'CODE_AND_LINK' | 'WITH_PRODUCTS'
  >('CODE');
  const [batchSortBy, setBatchSortBy] = useState<
    'ORIGINAL' | 'ID_DESC' | 'ID_ASC' | 'EMAIL_ASC' | 'NAME_ASC'
  >('ORIGINAL');
  const [batchCsvScope, setBatchCsvScope] = useState<'ALL_LINES' | 'ONLY_NEW' | 'ONLY_PROCESSED'>(
    'ALL_LINES'
  );

  // Batch Input & Preview
  const [rawIdsInput, setRawIdsInput] = useState<string>('');
  const [existingPanelMap, setExistingPanelMap] = useState<Record<string, ExistingPanelEntry>>({});
  const [preExistingBeforeBatchMap, setPreExistingBeforeBatchMap] = useState<
    Record<string, ExistingPanelEntry>
  >({});
  const [checkingDuplicates, setCheckingDuplicates] = useState<boolean>(false);
  const [csvFastBusy, setCsvFastBusy] = useState<boolean>(false);
  const [batchRows, setBatchRows] = useState<BatchOrderRow[]>([]);
  const [checkedBatchOrderIds, setCheckedBatchOrderIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  // Table Filters & Selection (including Date Range: Do dia X até dia X)
  const [search, setSearch] = useState('');
  const [appmaxSyncFilter, setAppmaxSyncFilter] = useState<'ALL' | 'SYNCED' | 'PENDING'>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [syncingRealDates, setSyncingRealDates] = useState<boolean>(false);
  const [autoDateSyncProgress, setAutoDateSyncProgress] = useState<string | null>(null);
  const autoCheckedDateIdsRef = useRef<Set<string>>(new Set());
  const autoDateSyncRunningRef = useRef<boolean>(false);
  const [selectedShipmentIds, setSelectedShipmentIds] = useState<string[]>([]);
  const [busyShipmentId, setBusyShipmentId] = useState<string | null>(null);
  const [bulkTableBusy, setBulkTableBusy] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportModalOnlyNew, setExportModalOnlyNew] = useState(false);
  const [showRestoreProductsModal, setShowRestoreProductsModal] = useState(false);
  const [bulkOpenSignal, setBulkOpenSignal] = useState(0);

  // Credential Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [accountLabel, setAccountLabel] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [environment, setEnvironment] = useState<'production' | 'sandbox'>('production');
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
        setAccounts(accList);
        setShippingModels(data.shippingModels || []);
        setProducts(data.products || []);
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
      if (dateFrom) {
        params.set('dateFrom', dateFrom);
      }
      if (dateTo) {
        params.set('dateTo', dateTo);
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
  }, [selectedAccountId, appmaxSyncFilter, statusFilter, dateFrom, dateTo, search]);

  useEffect(() => {
    setSelectedShipmentIds([]);
  }, [dateFrom, dateTo, appmaxSyncFilter, statusFilter]);

  useEffect(() => {
    loadAccountsAndCatalog();
  }, [loadAccountsAndCatalog]);

  useEffect(() => {
    loadAppmaxShipments();
  }, [loadAppmaxShipments]);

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
    }
  }, [selectedAccountId, accounts]);

  // All order lines in exact CSV order (preserving duplicate lines sent by Appmax!)
  const allInputOrderLines = useMemo(
    () => parseOrderLinesPreservingDuplicates(rawIdsInput),
    [rawIdsInput]
  );
  // Unique order IDs (each unique order is processed at most once!)
  const parsedInputIds = useMemo(
    () => Array.from(new Set(allInputOrderLines)),
    [allInputOrderLines]
  );
  const inFileDuplicateCount = allInputOrderLines.length - parsedInputIds.length;

  const parsedDateHints = useMemo(
    () => extractOrderDateHintsFromText(rawIdsInput),
    [rawIdsInput]
  );

  useEffect(() => {
    if (parsedInputIds.length === 0) {
      setExistingPanelMap({});
      setPreExistingBeforeBatchMap({});
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setCheckingDuplicates(true);
      try {
        const res = await fetch('/api/admin/appmax/csv-fast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'CHECK_DUPLICATES',
            orderIds: parsedInputIds,
            orderDateHints: parsedDateHints
          })
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.ok) {
          const inPanel = data.existingInPanel || {};
          setExistingPanelMap(inPanel);
          setPreExistingBeforeBatchMap(inPanel);
          if (Object.keys(parsedDateHints).length > 0) {
            loadAppmaxShipments();
          }
        }
      } catch {
        // ignore transient network failure
      } finally {
        if (!cancelled) setCheckingDuplicates(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedInputIds, parsedDateHints]);

  const alreadyInPanelIds = useMemo(
    () => parsedInputIds.filter((id) => Boolean(existingPanelMap[id])),
    [parsedInputIds, existingPanelMap]
  );
  const newIdsToProcess = useMemo(
    () => parsedInputIds.filter((id) => !existingPanelMap[id]),
    [parsedInputIds, existingPanelMap]
  );
  // Lines from the uploaded CSV that are NEW (not previously processed in panel or synced to Appmax before this batch)
  const onlyNewOrderLines = useMemo(
    () => allInputOrderLines.filter((oid) => !preExistingBeforeBatchMap[oid]),
    [allInputOrderLines, preExistingBeforeBatchMap]
  );
  // Lines from the uploaded/pasted list that have ALREADY BEEN PROCESSED in the panel
  const alreadyProcessedOrderLines = useMemo(
    () => allInputOrderLines.filter((oid) => Boolean(existingPanelMap[oid])),
    [allInputOrderLines, existingPanelMap]
  );

  const accountLabelMap = useMemo(
    () =>
      new Map(
        accounts.map((a) => [
          a.id,
          a.merchantName || a.accountLabel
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

  const appmaxMetrics = useMemo(() => {
    const total = shipments.length;
    const synced = shipments.filter((s) => s.appmaxSyncStatus === 'SYNCED').length;
    const pendingOrError = total - synced;
    return { total, synced, pendingOrError };
  }, [shipments]);

  const getPublicLink = (code: string) => {
    const cfg = settings?.publicBaseUrl?.trim() || '';
    const origin = typeof window !== 'undefined' ? window.location.origin : originUrl;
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

  const triggerCsvFileDownload = (
    items: Array<{
      idx: number;
      orderId: string;
      code: string;
      email: string;
      cpf: string;
      name: string;
      product?: string;
      status?: string;
      orderDate?: string;
    }>,
    filenamePrefix: string,
    overrideFormat?: 'CODE' | 'LINK' | 'CODE_AND_LINK' | 'WITH_PRODUCTS'
  ) => {
    const activeFormat = overrideFormat || batchDeliveryFormat;
    const valid = items
      .filter((x) => Boolean(x.code))
      .map((x) => ({
        ...x,
        link: getPublicLink(x.code)
      }));

    if (valid.length === 0) {
      toast('Nenhuma guia gerada para exportar.', 'error');
      return 0;
    }

    valid.sort((a, b) => {
      if (batchSortBy === 'ID_ASC') return Number(a.orderId) - Number(b.orderId);
      if (batchSortBy === 'ID_DESC') return Number(b.orderId) - Number(a.orderId);
      if (batchSortBy === 'EMAIL_ASC') {
        return (a.email || a.orderId).localeCompare(b.email || b.orderId);
      }
      if (batchSortBy === 'NAME_ASC') {
        return (a.name || a.orderId).localeCompare(b.name || b.orderId);
      }
      return a.idx - b.idx;
    });

    const escCsv = (val: string) => {
      const clean = (val || '').replace(/\r?\n/g, ' ').trim();
      return clean.includes(',') || clean.includes('"')
        ? `"${clean.replace(/"/g, '""')}"`
        : clean;
    };

    if (activeFormat === 'WITH_PRODUCTS') {
      const header = [
        'ID_Pedido',
        'Produtos_Processados',
        'Cliente',
        'Email',
        'CPF_Documento',
        'Codigo_Rastreamento',
        'Link_Rastreamento',
        'Status',
        'Data_Compra'
      ].join(',');

      const lines = [
        header,
        ...valid.map((item) =>
          [
            item.orderId,
            item.product || 'Produto processado',
            item.name || '',
            item.email || '',
            item.cpf || '',
            item.code,
            item.link,
            item.status || 'Processado',
            item.orderDate ? item.orderDate.slice(0, 10) : ''
          ]
            .map(escCsv)
            .join(',')
        )
      ];

      const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filenamePrefix}_produtos_${valid.length}_linhas_${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return valid.length;
    }

    const header =
      activeFormat === 'CODE_AND_LINK'
        ? '"Incluir ID do pedido, E-mail ou CPF do cliente na primeira coluna",Código de Rastreamento,Link de Rastreamento'
        : '"Incluir ID do pedido, E-mail ou CPF do cliente na primeira coluna",Código de Rastreamento';

    const lines = [
      header,
      ...valid.map((item) => {
        const col1 =
          batchCol1 === 'EMAIL'
            ? item.email || item.orderId
            : batchCol1 === 'CPF'
              ? item.cpf || item.orderId
              : item.orderId;
        const col2 =
          activeFormat === 'LINK'
            ? item.link
            : activeFormat === 'CODE_AND_LINK'
              ? `${item.code},${item.link}`
              : item.code;
        return `${col1},${col2}`;
      })
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}_${valid.length}_linhas_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return valid.length;
  };

  // Direct 1-click CSV download for the processed list shown in "Guias Vinculadas à Appmax" (or selected rows)
  const handleDownloadTableProcessedListCsv = (
    mode: 'APPMAX' | 'PRODUCTS',
    onlySelected = false
  ) => {
    const sourceList = onlySelected
      ? shipments.filter((s) => selectedShipmentIds.includes(s.id))
      : shipments;

    if (sourceList.length === 0) {
      toast('Nenhum pedido processado nesta lista para exportar.', 'error');
      return;
    }

    const items = sourceList.map((s, idx) => {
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
          .join(' | ') || 'Produto processado';
      const rawEmail = (s.customerEmail || '').trim();
      const statusPt = STATUS_METADATA[s.currentStatus]?.shortPt || s.currentStatus;

      return {
        idx,
        orderId: orderRef,
        code: s.trackingCode,
        email: rawEmail === 'cliente@comprador.com' ? '' : rawEmail,
        cpf: (s.customerDocument || '').toString().replace(/\D/g, ''),
        name: s.customerName || '',
        product: prods,
        status: statusPt,
        orderDate: s.orderCreatedAt || s.createdAt || ''
      };
    });

    const count = triggerCsvFileDownload(
      items,
      mode === 'PRODUCTS' ? 'lista_ja_processados' : 'appmax_ja_processados',
      mode === 'PRODUCTS'
        ? 'WITH_PRODUCTS'
        : batchDeliveryFormat === 'WITH_PRODUCTS'
          ? 'CODE'
          : batchDeliveryFormat
    );

    if (count > 0) {
      toast(
        mode === 'PRODUCTS'
          ? `CSV com produtos dos ${count} pedido(s) já processados baixado!`
          : `CSV Appmax dos ${count} pedido(s) já processados baixado!`,
        'success'
      );
    }
  };

  // Direct 1-click CSV download for orders in the pasted/uploaded input list that have ALREADY been processed
  const handleDownloadAlreadyProcessedFromInput = (includeProducts = false) => {
    if (alreadyProcessedOrderLines.length === 0) {
      toast('Nenhum pedido desta lista foi processado ainda no painel.', 'info');
      return;
    }

    const shipmentByOrderId = new Map<string, Shipment>();
    for (const s of shipments) {
      if (s.gatewayOrderId) {
        shipmentByOrderId.set(s.gatewayOrderId.replace(/^#/, ''), s);
      }
    }

    const items = alreadyProcessedOrderLines.map((oid, idx) => {
      const entry = existingPanelMap[oid];
      const ship = shipmentByOrderId.get(oid);
      const shipProds =
        ship?.items
          ?.map(
            (i) =>
              `${i.quantity}x ${i.productNameEsSnapshot}${
                i.variantLabel ? ` (${i.variantLabel})` : ''
              }`
          )
          .join(' | ') || '';
      const statusCode = ship?.currentStatus || (entry?.currentStatus as Shipment['currentStatus']);
      const statusPt = statusCode
        ? STATUS_METADATA[statusCode]?.shortPt || statusCode
        : 'Processado';

      return {
        idx,
        orderId: oid,
        code: entry?.trackingCode || ship?.trackingCode || '',
        email: entry?.customerEmail || '',
        cpf: entry?.customerDocument || '',
        name: entry?.customerName || ship?.customerName || '',
        product: entry?.productsSummary || shipProds || 'Produto processado',
        status: statusPt,
        orderDate: entry?.orderCreatedAt || ship?.orderCreatedAt || ship?.createdAt || ''
      };
    });

    const count = triggerCsvFileDownload(
      items,
      'appmax_lista_ja_processados',
      includeProducts ? 'WITH_PRODUCTS' : undefined
    );
    if (count > 0) {
      toast(
        includeProducts
          ? `CSV c/ produtos dos ${count} pedido(s) já processados da lista baixado!`
          : `CSV dos ${count} pedido(s) já processados da lista baixado!`,
        'success'
      );
    }
  };

  // Option 1: Instant CSV-Only Download (without adding shipments to the panel!)
  const handleDownloadCsvOnlyWithoutPanel = async (
    forceScope?: 'ALL_LINES' | 'ONLY_NEW' | 'ONLY_PROCESSED'
  ) => {
    if (allInputOrderLines.length === 0) {
      toast('Cole os IDs ou suba o CSV da Appmax primeiro.', 'error');
      return;
    }

    const activeScope = forceScope || batchCsvScope;
    if (activeScope === 'ONLY_PROCESSED') {
      handleDownloadAlreadyProcessedFromInput(batchDeliveryFormat === 'WITH_PRODUCTS');
      return;
    }

    const useOnlyNew = activeScope === 'ONLY_NEW';
    const targetLines = useOnlyNew ? onlyNewOrderLines : allInputOrderLines;

    if (targetLines.length === 0) {
      toast(
        'Nenhum pedido novo neste arquivo — todos já foram processados ou enviados para a Appmax anteriormente!',
        'info'
      );
      return;
    }

    setCsvFastBusy(true);
    try {
      const targetUniqueIds = Array.from(new Set(targetLines));
      const res = await fetch('/api/admin/appmax/csv-fast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'GENERATE_CSV_ONLY',
          orderIds: targetUniqueIds,
          countryCode: presetCountry
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast(data.error || 'Erro ao gerar códigos do CSV.', 'error');
        return;
      }

      const codeMap: Record<
        string,
        {
          code: string;
          customerName: string;
          customerEmail: string;
          customerDocument: string;
          productsSummary?: string;
          currentStatus?: string;
          orderCreatedAt?: string;
        }
      > = data.codeMap || {};

      const items = targetLines.map((oid, idx) => {
        const entry = codeMap[oid];
        return {
          idx,
          orderId: oid,
          code: (entry?.code || '').trim(),
          email: (entry?.customerEmail || '').trim(),
          cpf: (entry?.customerDocument || '').trim(),
          name: (entry?.customerName || '').trim(),
          product: (entry?.productsSummary || '').trim(),
          status: (entry?.currentStatus || '').trim(),
          orderDate: (entry?.orderCreatedAt || '').trim()
        };
      });

      const prefix = useOnlyNew ? 'appmax_apenas_novos' : 'appmax_apenas_csv';
      const count = triggerCsvFileDownload(items, prefix);
      if (count > 0) {
        toast(
          useOnlyNew
            ? `CSV baixado APENAS com os ${count} pedido(s) novos (excluindo já processados/enviados)!`
            : `CSV baixado com todas as ${count} linha(s) (sem adicionar pedidos ao painel)!`,
          'success'
        );
      }
    } finally {
      setCsvFastBusy(false);
    }
  };

  const runBatchOperation = async (previewOnly: boolean): Promise<BatchOrderRow[]> => {
    if (parsedInputIds.length === 0) {
      toast('Cole os IDs dos pedidos ou carregue o CSV da Appmax.', 'error');
      return [];
    }

    // Automatically remove in-file duplicates AND already-processed panel orders from processing!
    const targetIds =
      !previewOnly && checkedBatchOrderIds.length > 0
        ? Array.from(new Set(checkedBatchOrderIds)).filter((id) => !existingPanelMap[id])
        : newIdsToProcess;

    if (targetIds.length === 0) {
      toast(
        `Todos os ${parsedInputIds.length} pedido(s) únicos deste CSV já foram processados antes (nenhum processado 2x)! Use "Apenas Baixar CSV" para baixar o arquivo completo.`,
        'info'
      );
      return [];
    }

    if (!previewOnly && presetProductId === 'NEW' && !customProductNameEs.trim()) {
      toast('Digite o nome em espanhol do novo produto.', 'error');
      return [];
    }

    setBatchBusy(true);
    setBatchProgress({
      done: 0,
      total: targetIds.length,
      label: previewOnly
        ? 'Consultando pedidos novos na Appmax...'
        : 'Processando somente pedidos novos (sem duplicar)...'
    });

    const CHUNK_SIZE = 12;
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
            orderDateHints: parsedDateHints,
            accountId: selectedAccountId,
            previewOnly,
            allowOfflineFallback: true,
            sendEmail: batchSendEmail,
            pushTracking: accounts.length > 0,
            pushValueMode: batchDeliveryFormat === 'LINK' ? 'LINK' : 'CODE',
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
              applyPresetsToExisting: true,
              saveAsAccountDefault: isFirstChunk
            }
          })
        });

        const data = await res.json();
        if (!res.ok) {
          toast(data.error || 'Erro ao comunicar com o servidor.', 'error');
          break;
        }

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
            ? 'Consultando pedidos novos na Appmax...'
            : 'Processando somente pedidos novos (sem duplicar)...'
        });
      }

      if (previewOnly) {
        const okIds = accumulated.filter((r) => r.ok).map((r) => r.orderId);
        setCheckedBatchOrderIds(okIds);
        toast(
          `${okIds.length} pedido(s) novos prontos para processar (${alreadyInPanelIds.length} já processados antes foram ignorados).`,
          'success'
        );
      } else {
        // Immediately mark newly processed orders in existingPanelMap so they cannot be processed twice!
        const updatedExisting: Record<string, ExistingPanelEntry> = { ...existingPanelMap };
        for (const r of accumulated) {
          const code = (r.trackingCode || r.preview?.existingTrackingCode || '').trim();
          if (r.ok && code) {
            const rawEmail = (r.customerEmail || r.preview?.customerEmail || '').trim();
            updatedExisting[r.orderId] = {
              trackingCode: code,
              customerName: (r.customerName || r.preview?.customerName || '').trim(),
              customerEmail: rawEmail === 'cliente@comprador.com' ? '' : rawEmail,
              customerDocument: (r.customerDocument || r.preview?.customerDocument || '')
                .toString()
                .replace(/\D/g, ''),
              productsSummary: (r.preview?.productsSummary || '').trim(),
              orderCreatedAt: r.preview?.orderCreatedAt || '',
              appmaxSynced: Boolean(r.appmaxSynced)
            };
          }
        }
        setExistingPanelMap(updatedExisting);
        setCheckedBatchOrderIds([]);

        await Promise.all([loadAccountsAndCatalog(), loadAppmaxShipments()]);
        const skippedNote =
          alreadyInPanelIds.length > 0 || inFileDuplicateCount > 0
            ? ` (${alreadyInPanelIds.length} já no painel + ${inFileDuplicateCount} repetidos no arquivo ignorados do processamento)`
            : '';
        toast(
          `${accumulated.length} pedido(s) novos processados (${totalCreated} criado(s), ${totalLinked} vinculado(s), ${totalSynced} liberado(s) via API)${skippedNote}!`,
          'success'
        );
      }
      return accumulated;
    } finally {
      setBatchBusy(false);
      setBatchProgress(null);
    }
  };

  const handleDownloadProcessedBatchCsv = async (forceOnlyNew?: boolean) => {
    if (allInputOrderLines.length === 0 && batchRows.length === 0) {
      toast('Cole os IDs ou suba o CSV da Appmax primeiro.', 'error');
      return;
    }

    if (!forceOnlyNew && batchCsvScope === 'ONLY_PROCESSED') {
      handleDownloadAlreadyProcessedFromInput(batchDeliveryFormat === 'WITH_PRODUCTS');
      return;
    }

    const useOnlyNew = forceOnlyNew ?? batchCsvScope === 'ONLY_NEW';

    // Build lookup map starting with orders already in the panel
    const mergedByOrderId = new Map<
      string,
      { code: string; email: string; cpf: string; name: string; product: string; orderDate: string }
    >();

    for (const [oid, entry] of Object.entries(existingPanelMap)) {
      if (entry.trackingCode) {
        mergedByOrderId.set(oid, {
          code: entry.trackingCode,
          email: entry.customerEmail || '',
          cpf: entry.customerDocument || '',
          name: entry.customerName || '',
          product: entry.productsSummary || '',
          orderDate: entry.orderCreatedAt || ''
        });
      }
    }

    for (const r of batchRows) {
      const code = (r.trackingCode || r.preview?.existingTrackingCode || '').trim();
      if (code) {
        const rawEmail = (r.customerEmail || r.preview?.customerEmail || '').trim();
        mergedByOrderId.set(r.orderId, {
          code,
          email: rawEmail === 'cliente@comprador.com' ? '' : rawEmail,
          cpf: (r.customerDocument || r.preview?.customerDocument || '')
            .toString()
            .replace(/\D/g, ''),
          name: (r.customerName || r.preview?.customerName || '').trim(),
          product: (r.preview?.productsSummary || '').trim(),
          orderDate: r.preview?.orderCreatedAt || ''
        });
      }
    }

    // Process ONLY the remaining new unique IDs that don't have a panel tracking code yet
    const missingNewIds = parsedInputIds.filter((id) => !mergedByOrderId.has(id));
    if (missingNewIds.length > 0) {
      const processed = await runBatchOperation(false);
      for (const r of processed) {
        const code = (r.trackingCode || r.preview?.existingTrackingCode || '').trim();
        if (code) {
          const rawEmail = (r.customerEmail || r.preview?.customerEmail || '').trim();
          mergedByOrderId.set(r.orderId, {
            code,
            email: rawEmail === 'cliente@comprador.com' ? '' : rawEmail,
            cpf: (r.customerDocument || r.preview?.customerDocument || '')
              .toString()
              .replace(/\D/g, ''),
            name: (r.customerName || r.preview?.customerName || '').trim(),
            product: (r.preview?.productsSummary || '').trim(),
            orderDate: r.preview?.orderCreatedAt || ''
          });
        }
      }
    }

    const baseSourceLines =
      allInputOrderLines.length > 0 ? allInputOrderLines : batchRows.map((r) => r.orderId);
    const sourceOrderLines = useOnlyNew
      ? baseSourceLines.filter((oid) => !preExistingBeforeBatchMap[oid])
      : baseSourceLines;

    if (sourceOrderLines.length === 0) {
      toast(
        'Nenhum pedido novo para baixar (todos os pedidos deste arquivo já haviam sido processados/enviados antes)!',
        'info'
      );
      return;
    }

    const items = sourceOrderLines.map((oid, idx) => {
      const found = mergedByOrderId.get(oid);
      return {
        idx,
        orderId: oid,
        code: found?.code || '',
        email: found?.email || '',
        cpf: found?.cpf || '',
        name: found?.name || '',
        product: found?.product || '',
        orderDate: found?.orderDate || ''
      };
    });

    const prefix = useOnlyNew ? 'appmax_rastreios_novos' : 'appmax_rastreios';
    const count = triggerCsvFileDownload(items, prefix);
    if (count > 0) {
      toast(
        useOnlyNew
          ? `CSV baixado APENAS com os ${count} pedido(s) novos (sem já processados/enviados)!`
          : `CSV completo baixado com todas as ${count} linha(s) (incluindo linhas repetidas exigidas pela Appmax)!`,
        'success'
      );
    }
  };

  const applyQuickDateRange = (preset: 'TODAY' | 'YESTERDAY' | 'LAST_7' | 'CLEAR') => {
    if (preset === 'CLEAR') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    const fmt = (d: Date) => {
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    };
    const now = new Date();
    if (preset === 'TODAY') {
      const t = fmt(now);
      setDateFrom(t);
      setDateTo(t);
    } else if (preset === 'YESTERDAY') {
      const y = new Date(now.getTime() - 86400_000);
      const ys = fmt(y);
      setDateFrom(ys);
      setDateTo(ys);
    } else if (preset === 'LAST_7') {
      const s = new Date(now.getTime() - 6 * 86400_000);
      setDateFrom(fmt(s));
      setDateTo(fmt(now));
    }
  };

  // Automatically backfill the REAL Appmax purchase date (order_created_at) on load for any existing Appmax shipments
  useEffect(() => {
    if (accounts.length === 0 || autoDateSyncRunningRef.current) return;
    let cancelled = false;

    const runAutoBackfill = async () => {
      autoDateSyncRunningRef.current = true;
      let totalUpdated = 0;
      let totalChecked = 0;

      try {
        for (let round = 0; round < 10; round++) {
          if (cancelled) break;
          const excludeIds = Array.from(autoCheckedDateIdsRef.current);
          const res = await fetch('/api/admin/appmax/sync-dates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ excludeIds })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok || Number(data.checkedCount || 0) === 0) {
            break;
          }

          const checkedIds: string[] = Array.isArray(data.checkedIds) ? data.checkedIds : [];
          for (const id of checkedIds) {
            autoCheckedDateIdsRef.current.add(id);
          }

          totalChecked += Number(data.checkedCount || 0);
          totalUpdated += Number(data.updatedCount || 0);

          if (!cancelled) {
            setAutoDateSyncProgress(
              `Buscando data real da compra na Appmax (${totalUpdated} sincronizada(s) de ${totalChecked} consultada(s))...`
            );
            if (Number(data.updatedCount || 0) > 0) {
              await loadAppmaxShipments();
            }
          }

          if (!data.hasMore) break;
        }
      } catch {
        // Ignore transient failure
      } finally {
        autoDateSyncRunningRef.current = false;
        if (!cancelled) {
          setAutoDateSyncProgress(null);
        }
      }
    };

    runAutoBackfill();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts.length]);

  const handleSyncRealOrderDates = async () => {
    setSyncingRealDates(true);
    try {
      autoCheckedDateIdsRef.current.clear();
      let totalUpdated = 0;
      const seen: string[] = [];
      for (let round = 0; round < 6; round++) {
        const res = await fetch('/api/admin/appmax/sync-dates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ forceAll: true, excludeIds: seen })
        });
        const data = await res.json();
        if (!res.ok) {
          toast(data.error || 'Erro ao buscar datas reais na Appmax.', 'error');
          return;
        }
        const checkedIds: string[] = Array.isArray(data.checkedIds) ? data.checkedIds : [];
        if (checkedIds.length === 0) break;
        seen.push(...checkedIds);
        totalUpdated += Number(data.updatedCount || 0);
        if (!data.hasMore) break;
      }

      if (totalUpdated > 0) {
        toast(
          `${totalUpdated} pedido(s) sincronizados com a data real da compra na Appmax!`,
          'success'
        );
        await loadAppmaxShipments();
      } else {
        toast(
          'Nenhum pedido encontrado nas APIs conectadas. Conecte a API da loja dona desses pedidos ou cole a lista da Appmax com datas.',
          'info'
        );
      }
    } finally {
      setSyncingRealDates(false);
    }
  };

  const handleCopyLink = async (code: string) => {
    await navigator.clipboard.writeText(getPublicLink(code));
    toast(`Link da guia ${code} copiado!`, 'info');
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
      if (res.ok) loadAppmaxShipments();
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
      if (res.ok) {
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
      const res = await fetch(`/api/admin/shipments/${s.id}/push-appmax`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Falha ao enviar rastreio para a Appmax.', 'error');
      } else {
        toast(`Código ${s.trackingCode} gravado na Appmax!`, 'success');
      }
      loadAppmaxShipments();
    } finally {
      setBusyShipmentId(null);
    }
  };

  const handleBulkApplyPresetsToTable = async () => {
    if (selectedShipmentIds.length === 0) return;
    setBulkTableBusy(true);
    try {
      const payload: Record<string, unknown> = {
        appmaxAccountId: selectedAccountId,
        targetScope: 'SELECTED',
        shipmentIds: selectedShipmentIds,
        saveAsAppmaxDefault: true,
        productId: presetProductId === 'NEW' ? 'KEEP' : presetProductId,
        shippingModelId: presetShippingModelId,
        partnerHandoffEnabled: presetPartnerHandoff,
        absentRetryEnabled: presetAbsentRetry
      };
      if (presetProductId === 'NEW' && customProductNameEs.trim()) {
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
      if (res.ok) {
        toast(`${data.updatedCount} guia(s) atualizada(s)!`, 'success');
        await Promise.all([loadAccountsAndCatalog(), loadAppmaxShipments()]);
      }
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
        toast(`${data.synced} guia(s) sincronizada(s) na Appmax!`, 'success');
        if (data.failed === 0) setSelectedShipmentIds([]);
        loadAppmaxShipments();
      }
    } finally {
      setBulkTableBusy(false);
    }
  };

  const resetAccountForm = () => {
    setEditingId(null);
    setAccountLabel('');
    setClientId('');
    setClientSecret('');
    setEnvironment('production');
  };

  const handleEditAccount = (acc: AppmaxAccount) => {
    setShowCredentialsPanel(true);
    setEditingId(acc.id);
    setAccountLabel(acc.accountLabel);
    setClientId(acc.clientId);
    setClientSecret('');
    setEnvironment(acc.environment);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || (!editingId && !clientSecret.trim())) {
      toast('Informe o Client ID e o Secret da loja Appmax.', 'error');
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
          accountLabel: accountLabel.trim() || 'Appmax Principal',
          clientId,
          clientSecret: clientSecret || undefined,
          environment
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao salvar loja Appmax.', 'error');
        return;
      }
      toast(
        data.message || 'Loja Appmax conectada com sucesso!',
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
      if (res.ok) {
        setSelectedAccountId('ALL');
        await Promise.all([loadAccountsAndCatalog(), loadAppmaxShipments()]);
        toast(
          data.removedCount > 0
            ? `${data.removedCount} conexão(ões) repetida(s) removida(s)!`
            : `Nenhuma loja duplicada (${data.remainingCount} loja(s) única(s)).`,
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
        toast(data.apiMessage || 'Conexão validada!', 'success');
        await loadAccountsAndCatalog();
      } else {
        toast(data.error || 'Falha na autenticação.', 'error');
      }
    } finally {
      setTestingAccountId(null);
    }
  };

  const handleDeleteAccount = async (acc: AppmaxAccount) => {
    if (!confirm(`Remover a loja Appmax "${acc.accountLabel}"?`)) return;
    await fetch(`/api/admin/appmax/accounts/${acc.id}`, { method: 'DELETE' });
    toast('Loja removida.', 'info');
    if (selectedAccountId === acc.id) setSelectedAccountId('ALL');
    loadAccountsAndCatalog();
  };

  return (
    <div className="space-y-4">
      {/* Clean Header — Zero Horizontal Scroll */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Appmax &amp; Liberação de Saques
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Processe pedidos pendentes por ID ou CSV, gere guias + links e libere seus saques via API.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {accounts.length > 0 && (
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
            >
              <option value="ALL">Todas as Lojas ({accounts.length})</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.merchantName
                    ? `${acc.merchantName} (#${acc.merchantId || '?'})`
                    : acc.accountLabel}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowRestoreProductsModal(true)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 px-3 text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-700" />
            Restaurar Produtos Reais
          </button>

          <Link
            href={`/admin/relatorio-auditoria?accountId=${encodeURIComponent(
              selectedAccountId
            )}${dateFrom ? `&dateFrom=${encodeURIComponent(dateFrom)}` : ''}${
              dateTo ? `&dateTo=${encodeURIComponent(dateTo)}` : ''
            }`}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-900 bg-white hover:bg-slate-900 text-slate-900 hover:text-white px-3 text-xs font-semibold transition-colors"
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Relatório Auditoria (PDF/CSV)
          </Link>

          <button
            type="button"
            onClick={() => {
              setExportModalOnlyNew(true);
              setShowExportModal(true);
            }}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3 text-xs font-semibold cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Baixar CSV Só Novos
          </button>

          <button
            type="button"
            onClick={() => {
              setExportModalOnlyNew(false);
              setShowExportModal(true);
            }}
            className="h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-3 text-xs font-medium cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={() => setShowCredentialsPanel((v) => !v)}
            className="h-8 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white px-3 text-xs font-medium cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            {showCredentialsPanel ? 'Fechar Conexões' : `Lojas Conectadas (${accounts.length})`}
          </button>
        </div>
      </div>

      {/* Automatic Duplicate Warning Banner */}
      {duplicateStoresSummary.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-950 font-medium">
            Loja(s) conectada(s) em duplicidade:{' '}
            <strong>
              {duplicateStoresSummary.map((d) => `${d.title} (${d.count}x)`).join(', ')}
            </strong>
          </span>
          <button
            type="button"
            disabled={deduping}
            onClick={handleDeduplicateAccounts}
            className="h-7 px-3 rounded bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer"
          >
            {deduping ? 'Unificando...' : 'Unificar Duplicadas'}
          </button>
        </div>
      )}

      {/* Clean Connections Drawer */}
      {showCredentialsPanel && (
        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-4 shadow-2xs">
          <form onSubmit={handleSaveAccount} className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Plug className="w-3.5 h-3.5" />
                {editingId
                  ? 'Editar Loja Appmax'
                  : 'Conectar Loja Appmax (Menu API → Gerar credenciais → Usar loja existente)'}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetAccountForm}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                placeholder="Apelido (opcional — detecta automático)"
                className="h-8 rounded-md border border-slate-200 px-2.5 text-xs"
              />
              <input
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="Client ID *"
                required
                className="h-8 rounded-md border border-slate-200 px-2.5 text-xs font-mono"
              />
              <input
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={editingId ? 'Novo Secret (vazio = manter)' : 'Client Secret *'}
                required={!editingId}
                className="h-8 rounded-md border border-slate-200 px-2.5 text-xs font-mono"
              />
              <div className="flex gap-2">
                <select
                  value={environment}
                  onChange={(e) =>
                    setEnvironment(e.target.value === 'sandbox' ? 'sandbox' : 'production')
                  }
                  className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs"
                >
                  <option value="production">Produção</option>
                  <option value="sandbox">Sandbox</option>
                </select>
                <button
                  type="submit"
                  disabled={savingAccount}
                  className="flex-1 h-8 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-3 cursor-pointer disabled:opacity-50"
                >
                  {savingAccount ? 'Validando...' : editingId ? 'Salvar' : 'Conectar'}
                </button>
              </div>
            </div>
          </form>

          {accounts.length > 0 && (
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">
                  Lojas Salvas ({accounts.length})
                </span>
                <button
                  type="button"
                  disabled={deduping}
                  onClick={handleDeduplicateAccounts}
                  className="text-[11px] font-semibold text-slate-700 hover:underline cursor-pointer"
                >
                  {deduping ? 'Verificando...' : 'Verificar duplicadas'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {accounts.map((acc) => {
                  const whUrl = `${originUrl}/api/webhooks/appmax/${acc.id}`;
                  return (
                    <div
                      key={acc.id}
                      className="rounded-md border border-slate-200 p-2.5 bg-slate-50/50 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {acc.accountLabel}
                          </span>
                          {(acc.merchantName || acc.merchantId) && (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                              <ShieldCheck className="w-2.5 h-2.5" />
                              Real: {acc.merchantName || 'Loja'} #{acc.merchantId}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                          ID: {acc.clientId}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(whUrl);
                            toast('URL de Webhook copiada!', 'info');
                          }}
                          title="Copiar URL de Webhook desta loja"
                          className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] text-slate-700 cursor-pointer"
                        >
                          Webhook
                        </button>
                        <button
                          type="button"
                          disabled={testingAccountId === acc.id}
                          onClick={() => handleTestAccount(acc)}
                          className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 cursor-pointer"
                        >
                          {testingAccountId === acc.id ? '...' : 'Testar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditAccount(acc)}
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAccount(acc)}
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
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

      {/* Clean 3-Card Summary */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-3 divide-x divide-slate-200">
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Total Guias Appmax</span>
          <span className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5 block">
            {appmaxMetrics.total}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-emerald-700 block">Liberadas na Appmax</span>
          <span className="text-xl font-semibold text-emerald-700 tabular-nums mt-0.5 block">
            {appmaxMetrics.synced}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] font-medium text-amber-700 block">Pendentes</span>
          <span className="text-xl font-semibold text-amber-700 tabular-nums mt-0.5 block">
            {appmaxMetrics.pendingOrError}
          </span>
        </div>
      </div>

      {/* Focused 2-Column Batch Processor (Zero Clutter) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column: Order IDs or CSV */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-900">
                1. IDs dos Pedidos ou CSV da Appmax{' '}
                {allInputOrderLines.length > 0 && (
                  <span className="text-emerald-700">
                    ({allInputOrderLines.length} linha(s) • {parsedInputIds.length} único(s))
                  </span>
                )}
              </label>
              <div className="flex items-center gap-2">
                {rawIdsInput.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawIdsInput('');
                      setBatchRows([]);
                      setCheckedBatchOrderIds([]);
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
                <label className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-800 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  Subir CSV
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const lines = parseOrderLinesPreservingDuplicates(await file.text());
                      if (lines.length === 0) {
                        toast('Nenhum ID numérico encontrado no arquivo.', 'error');
                      } else {
                        const uniqCount = new Set(lines).size;
                        setRawIdsInput(lines.join('\n'));
                        setBatchRows([]);
                        setCheckedBatchOrderIds([]);
                        toast(
                          `${lines.length} linha(s) carregadas do CSV (${uniqCount} pedido(s) único(s) — linhas repetidas mantidas no CSV)!`,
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
              rows={5}
              value={rawIdsInput}
              onChange={(e) => setRawIdsInput(e.target.value)}
              placeholder={`Cole os IDs pendentes da Appmax ou suba o CSV:\n137661957\n137661814\n137661750...`}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
            />

            {allInputOrderLines.length > 0 && (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-slate-900">
                  CSV de saída: {allInputOrderLines.length} linha(s)
                </span>
                {inFileDuplicateCount > 0 && (
                  <span className="text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 font-medium">
                    {inFileDuplicateCount} repetida(s) no arquivo (mantidas no CSV, sem processar 2x)
                  </span>
                )}
                {checkingDuplicates ? (
                  <span className="text-slate-500">Verificando duplicados no painel...</span>
                ) : (
                  <>
                    {alreadyInPanelIds.length > 0 && (
                      <span className="text-blue-800 bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5 font-medium">
                        {alreadyInPanelIds.length} já no painel (removidos do processamento, mantidos no CSV)
                      </span>
                    )}
                    <span className="text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 font-semibold">
                      {newIdsToProcess.length} novo(s) p/ processar
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Clean Product & Delivery Rules */}
          <div className="lg:col-span-6 space-y-3 bg-slate-50/70 border border-slate-200/80 rounded-md p-3.5">
            <span className="text-xs font-semibold text-slate-900 block">
              2. Produto e Modelo de Entrega das Guias
            </span>

            <div className="space-y-2">
              <select
                value={presetProductId}
                onChange={(e) => {
                  setPresetProductId(e.target.value);
                  const p = products.find((x) => x.id === e.target.value);
                  if (p) setPresetVariantLabel(p.variants[0] || '');
                }}
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="KEEP">Produto: Usar padrão do pedido</option>
                <option value="NEW">+ Criar novo produto rápido</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    Produto: {p.nameEs}
                  </option>
                ))}
              </select>

              {presetProductId === 'NEW' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={customProductNameEs}
                    onChange={(e) => setCustomProductNameEs(e.target.value)}
                    placeholder="Nome em Espanhol *"
                    className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                  <input
                    value={customProductImageUrl}
                    onChange={(e) => setCustomProductImageUrl(e.target.value)}
                    placeholder="URL da foto (opcional)"
                    className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={presetCountry}
                onChange={(e) => setPresetCountry(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                {COUNTRY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.namePt} ({c.code})
                  </option>
                ))}
              </select>

              <select
                value={presetShippingModelId}
                onChange={(e) => setPresetShippingModelId(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                {shippingModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.namePt}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPresetPartnerHandoff((v) => !v)}
                  className={`h-7 px-2.5 rounded text-[11px] font-medium border cursor-pointer ${
                    presetPartnerHandoff
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  Parceira +24h: {presetPartnerHandoff ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setPresetAbsentRetry((v) => !v)}
                  className={`h-7 px-2.5 rounded text-[11px] font-medium border cursor-pointer ${
                    presetAbsentRetry
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  3 Tentativas: {presetAbsentRetry ? 'ON' : 'OFF'}
                </button>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchSendEmail}
                  onChange={(e) => setBatchSendEmail(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Enviar e-mail ao cliente</span>
              </label>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        {batchProgress && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-800">
              <span>{batchProgress.label}</span>
              <span>
                {batchProgress.done} / {batchProgress.total}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-slate-900 transition-all duration-300"
                style={{
                  width: `${Math.round(
                    (batchProgress.done / Math.max(1, batchProgress.total)) * 100
                  )}%`
                }}
              />
            </div>
          </div>
        )}

        {/* CSV Format, Order, Scope (All vs Only New) & Code-vs-Link Controls + Action Buttons */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Quais Pedidos Incluir no CSV
              </label>
              <select
                value={batchCsvScope}
                onChange={(e) =>
                  setBatchCsvScope(
                    e.target.value as 'ALL_LINES' | 'ONLY_NEW' | 'ONLY_PROCESSED'
                  )
                }
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
              >
                <option value="ALL_LINES">
                  Todos do CSV enviado ({allInputOrderLines.length} linhas)
                </option>
                <option value="ONLY_NEW">
                  Apenas Pedidos NOVOS — sem já processados/enviados ({onlyNewOrderLines.length})
                </option>
                <option value="ONLY_PROCESSED">
                  Apenas JÁ PROCESSADOS desta lista ({alreadyProcessedOrderLines.length})
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                1ª Coluna do CSV (Identificar por)
              </label>
              <select
                value={batchCol1}
                onChange={(e) =>
                  setBatchCol1(e.target.value as 'ORDER_ID' | 'EMAIL' | 'CPF')
                }
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="ORDER_ID">ID do Pedido Appmax</option>
                <option value="EMAIL">E-mail do Cliente (ou ID se vazio)</option>
                <option value="CPF">CPF / Documento (ou ID se vazio)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Entregar no Rastreio (Código ou Link)
              </label>
              <select
                value={batchDeliveryFormat}
                onChange={(e) =>
                  setBatchDeliveryFormat(
                    e.target.value as 'CODE' | 'LINK' | 'CODE_AND_LINK' | 'WITH_PRODUCTS'
                  )
                }
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="CODE">Somente Código (ex: ARWRYH3490)</option>
                <option value="LINK">Somente Link (https://www.logirutas.com/track/...)</option>
                <option value="CODE_AND_LINK">Código + Link (2 colunas)</option>
                <option value="WITH_PRODUCTS">
                  Completo c/ Produto(s) + Código + Link
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Ordem das Linhas
              </label>
              <select
                value={batchSortBy}
                onChange={(e) =>
                  setBatchSortBy(
                    e.target.value as
                      | 'ORIGINAL'
                      | 'ID_DESC'
                      | 'ID_ASC'
                      | 'EMAIL_ASC'
                      | 'NAME_ASC'
                  )
                }
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="ORIGINAL">Ordem original do CSV enviado</option>
                <option value="ID_DESC">Por ID do Pedido (Maior → Menor)</option>
                <option value="ID_ASC">Por ID do Pedido (Menor → Maior)</option>
                <option value="EMAIL_ASC">Por E-mail (A → Z)</option>
                <option value="NAME_ASC">Por Nome do Cliente (A → Z)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={batchBusy || csvFastBusy || allInputOrderLines.length === 0}
                onClick={() => handleDownloadCsvOnlyWithoutPanel()}
                title="Preenche o CSV e baixa na hora sem adicionar pedidos ao painel"
                className="h-9 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                {csvFastBusy
                  ? 'Gerando CSV...'
                  : batchCsvScope === 'ONLY_NEW'
                    ? `Apenas Baixar CSV — Só Novos (${onlyNewOrderLines.length})`
                    : batchCsvScope === 'ONLY_PROCESSED'
                      ? `Baixar CSV Já Processados (${alreadyProcessedOrderLines.length})`
                      : `Apenas Baixar Arquivo CSV (${allInputOrderLines.length || 0} linhas)`}
              </button>

              {batchCsvScope !== 'ONLY_NEW' &&
                allInputOrderLines.length > 0 &&
                onlyNewOrderLines.length < allInputOrderLines.length && (
                  <button
                    type="button"
                    disabled={batchBusy || csvFastBusy || onlyNewOrderLines.length === 0}
                    onClick={() => handleDownloadCsvOnlyWithoutPanel('ONLY_NEW')}
                    title="Baixa o CSV somente com os pedidos novos, ignorando os já processados ou enviados para a Appmax"
                    className="h-9 inline-flex items-center gap-1.5 rounded-md border border-slate-900 bg-white hover:bg-slate-50 text-slate-900 px-3 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Baixar Só Novos ({onlyNewOrderLines.length})
                  </button>
                )}

              {alreadyProcessedOrderLines.length > 0 && (
                <>
                  {batchCsvScope !== 'ONLY_PROCESSED' && (
                    <button
                      type="button"
                      disabled={batchBusy || csvFastBusy}
                      onClick={() => handleDownloadAlreadyProcessedFromInput(false)}
                      title="Baixa o CSV p/ Appmax apenas dos pedidos desta lista que já foram processados"
                      className="h-9 inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-50 hover:bg-blue-100 text-blue-950 px-3 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-blue-700" />
                      Baixar Já Processados ({alreadyProcessedOrderLines.length})
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={batchBusy || csvFastBusy}
                    onClick={() => handleDownloadAlreadyProcessedFromInput(true)}
                    title="Baixa o CSV com os produtos e rastreios dos pedidos desta lista que já foram processados"
                    className="h-9 inline-flex items-center gap-1.5 rounded-md border border-indigo-700 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 px-3 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-700" />
                    CSV Produtos Já Processados ({alreadyProcessedOrderLines.length})
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={batchBusy || csvFastBusy || newIdsToProcess.length === 0}
                onClick={() => runBatchOperation(true)}
                className="h-9 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <DownloadCloud className="w-3.5 h-3.5" />
                Prévia Novos ({newIdsToProcess.length})
              </button>

              <button
                type="button"
                disabled={batchBusy || csvFastBusy || newIdsToProcess.length === 0}
                onClick={() => runBatchOperation(false)}
                className="h-9 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${batchBusy ? 'animate-spin' : ''}`} />
                Processar Só Novos no Painel (
                {checkedBatchOrderIds.filter((id) => !existingPanelMap[id]).length > 0
                  ? checkedBatchOrderIds.filter((id) => !existingPanelMap[id]).length
                  : newIdsToProcess.length}
                )
              </button>
            </div>

            {allInputOrderLines.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {batchCsvScope !== 'ONLY_NEW' &&
                  onlyNewOrderLines.length > 0 &&
                  onlyNewOrderLines.length < allInputOrderLines.length && (
                    <button
                      type="button"
                      disabled={batchBusy || csvFastBusy}
                      onClick={() => handleDownloadProcessedBatchCsv(true)}
                      className="h-9 inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-white hover:bg-emerald-50 text-emerald-900 px-3 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                      Processar + Baixar Só Novos ({onlyNewOrderLines.length})
                    </button>
                  )}

                <button
                  type="button"
                  disabled={batchBusy || csvFastBusy}
                  onClick={() => handleDownloadProcessedBatchCsv()}
                  className="h-9 inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  {batchCsvScope === 'ONLY_NEW'
                    ? `Processar + Baixar Só Novos (${onlyNewOrderLines.length})`
                    : batchCsvScope === 'ONLY_PROCESSED'
                      ? `Baixar Já Processados (${alreadyProcessedOrderLines.length})`
                      : `Processar Novos (${newIdsToProcess.length}) + Baixar CSV (${allInputOrderLines.length})`}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Separated Preview / Results List */}
        {batchRows.length > 0 && (
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    batchRows.filter((r) => r.ok).length > 0 &&
                    checkedBatchOrderIds.length === batchRows.filter((r) => r.ok).length
                  }
                  onChange={(e) =>
                    setCheckedBatchOrderIds(
                      e.target.checked ? batchRows.filter((r) => r.ok).map((r) => r.orderId) : []
                    )
                  }
                  className="rounded border-slate-300"
                />
                <span>
                  Resultado do Lote ({batchRows.filter((r) => r.ok).length} encontrados de{' '}
                  {batchRows.length})
                </span>
              </label>
              <button
                type="button"
                onClick={() => setBatchRows([])}
                className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Fechar prévia
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
              {batchRows.map((r) => {
                const code = r.trackingCode || r.preview?.existingTrackingCode || null;
                return (
                  <div
                    key={r.orderId}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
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
                        className="rounded border-slate-300"
                      />
                      <span className="font-mono font-semibold text-slate-900">#{r.orderId}</span>
                      {r.ok && r.preview ? (
                        <span className="text-slate-600 truncate">
                          {r.preview.customerName} ({r.preview.customerEmail})
                          {r.preview.orderCreatedAt
                            ? ` · Compra Appmax: ${formatDateTimePt(r.preview.orderCreatedAt)}`
                            : ''}
                        </span>
                      ) : !r.ok ? (
                        <span className="text-rose-600 truncate">{r.error}</span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {r.ok && r.trackingCode ? (
                        <span className="font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-[11px]">
                          {r.trackingCode} {r.appmaxSynced ? '· ✓ Liberado' : ''}
                        </span>
                      ) : r.ok && code ? (
                        <span className="text-[11px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                          Vinculado: {code}
                        </span>
                      ) : r.ok ? (
                        <span className="text-[11px] text-slate-500">Pronto p/ gerar</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Unified Bulk Order Editor for Appmax Guides */}
      <div id="appmax-bulk-editor">
        <BulkOrderEditorPanel
          mode="APPMAX"
          scopeId={selectedAccountId}
          scopeLabel={
            selectedAccountId === 'ALL'
              ? 'Todas as Lojas Appmax'
              : accountLabelMap.get(selectedAccountId) || 'Loja Appmax'
          }
          appmaxAccount={
            selectedAccountId !== 'ALL'
              ? accounts.find((a) => a.id === selectedAccountId) || null
              : accounts[0] || null
          }
          shippingModels={shippingModels}
          selectedIds={selectedShipmentIds}
          visibleIds={shipments.map((s) => s.id)}
          forceOpenSignal={bulkOpenSignal}
          onApplied={() => {
            loadAccountsAndCatalog();
            loadAppmaxShipments();
          }}
        />
      </div>

      {/* Zero-Scroll Appmax Guides Table */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs">
        <div className="p-3 border-b border-slate-200 bg-slate-50/50 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Guias Vinculadas à Appmax ({shipments.length})
              </span>

              {shipments.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadTableProcessedListCsv(
                        'PRODUCTS',
                        selectedShipmentIds.length > 0
                      )
                    }
                    title="Baixar CSV com os produtos, clientes e códigos/links de rastreio da lista já processada"
                    className="h-7 inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-2.5 text-[11px] font-semibold cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    Baixar CSV Produtos Processados (
                    {selectedShipmentIds.length > 0 ? selectedShipmentIds.length : shipments.length}
                    )
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadTableProcessedListCsv(
                        'APPMAX',
                        selectedShipmentIds.length > 0
                      )
                    }
                    title="Baixar CSV padrão Appmax (2 colunas) da lista já processada"
                    className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 px-2.5 text-[11px] font-medium cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" />
                    CSV Appmax da Lista (
                    {selectedShipmentIds.length > 0 ? selectedShipmentIds.length : shipments.length}
                    )
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar #ID, guia ou cliente..."
                  className="h-8 pl-8 pr-3 rounded-md border border-slate-200 bg-white text-xs w-52"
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
                <option value="SYNCED">✓ Liberados</option>
                <option value="PENDING">Pendentes (Novos / Não enviados)</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="ALL">Status: Todos</option>
                {ALL_STATUSES.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.shortPt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date Range Filter: Data REAL em que o pedido foi feito na Appmax */}
          <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 mr-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                Data da compra na Appmax:
              </span>

              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                title="Do dia (Data Inicial)"
                className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800"
              />
              <span className="text-[11px] text-slate-500">até</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                title="Até o dia (Data Final)"
                className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800"
              />

              <button
                type="button"
                onClick={() => applyQuickDateRange('TODAY')}
                className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => applyQuickDateRange('YESTERDAY')}
                className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
              >
                Ontem
              </button>
              <button
                type="button"
                onClick={() => applyQuickDateRange('LAST_7')}
                className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
              >
                7 dias
              </button>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => applyQuickDateRange('CLEAR')}
                  className="h-7 px-2 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700 cursor-pointer"
                >
                  Limpar datas
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {accounts.length > 0 && (
                <button
                  type="button"
                  disabled={syncingRealDates}
                  onClick={handleSyncRealOrderDates}
                  title="Busca na API da Appmax a data real em que cada compra foi feita"
                  className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-[11px] font-medium text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingRealDates ? 'animate-spin' : ''}`} />
                  {syncingRealDates ? 'Buscando datas...' : 'Sincronizar datas reais'}
                </button>
              )}

              {(dateFrom || dateTo) && shipments.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedShipmentIds(shipments.map((s) => s.id));
                      setBulkOpenSignal((n) => n + 1);
                      document
                        .getElementById('appmax-bulk-editor')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="h-7 px-2.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Editar só este período ({shipments.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setExportModalOnlyNew(false);
                      setShowExportModal(true);
                    }}
                    className="h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    CSV deste período ({shipments.length})
                  </button>
                </>
              )}
            </div>
          </div>

          {autoDateSyncProgress && (
            <div className="rounded border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] text-blue-900 flex items-center gap-2">
              <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
              <span>{autoDateSyncProgress}</span>
            </div>
          )}

          {(dateFrom || dateTo) && (
            <div className="rounded border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-[11px] text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Filtrando pela data da compra na Appmax:</strong> exibindo apenas os{' '}
                <strong>{shipments.length}</strong> pedido(s) comprados na Appmax neste período (não
                usa a data do painel). Qualquer edição em massa altera somente esses pedidos, sem
                mexer nos recentes fora dessas datas.
              </span>
            </div>
          )}
        </div>

        {selectedShipmentIds.length > 0 && (
          <div className="px-3 py-2 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>{selectedShipmentIds.length} selecionada(s)</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setBulkOpenSignal((n) => n + 1);
                  document
                    .getElementById('appmax-bulk-editor')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                className="h-7 px-2.5 rounded bg-white text-slate-900 font-semibold hover:bg-slate-100 cursor-pointer"
              >
                Editar em Massa ({selectedShipmentIds.length})
              </button>
              <button
                type="button"
                disabled={bulkTableBusy}
                onClick={handleBulkApplyPresetsToTable}
                className="h-7 px-2.5 rounded border border-slate-600 bg-slate-800 text-white font-medium hover:bg-slate-700 cursor-pointer"
              >
                Aplicar Produto/Prazo Acima
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTableProcessedListCsv('PRODUCTS', true)}
                className="h-7 px-2.5 rounded border border-emerald-400 bg-emerald-900/40 text-emerald-100 font-semibold hover:bg-emerald-800/60 cursor-pointer"
              >
                CSV c/ Produtos ({selectedShipmentIds.length})
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTableProcessedListCsv('APPMAX', true)}
                className="h-7 px-2.5 rounded border border-slate-600 bg-slate-800 text-white font-medium hover:bg-slate-700 cursor-pointer"
              >
                CSV Appmax ({selectedShipmentIds.length})
              </button>
              <button
                type="button"
                disabled={bulkTableBusy}
                onClick={handleBulkPushTableToAppmax}
                className="h-7 px-2.5 rounded bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 cursor-pointer"
              >
                Reenviar p/ Appmax
              </button>
              <button
                type="button"
                onClick={() => setSelectedShipmentIds([])}
                className="text-slate-300 hover:text-white px-1.5 cursor-pointer"
              >
                Desmarcar
              </button>
            </div>
          </div>
        )}

        <div className="w-full">
          <table className="w-full lg:table-fixed text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-white text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pl-4 pr-2 w-9">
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
                <th className="py-2.5 px-3 lg:w-[24%]">Pedido Appmax &amp; Guia</th>
                <th className="py-2.5 px-3 lg:w-[34%]">Cliente &amp; Produto</th>
                <th className="py-2.5 px-3 lg:w-[21%]">Status &amp; Prazo</th>
                <th className="py-2.5 pl-3 pr-4 lg:w-[21%] text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading || loadingShipments ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Carregando guias...
                  </td>
                </tr>
              ) : shipments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Nenhuma guia Appmax neste filtro ainda. Cole os IDs acima e clique em{' '}
                    <strong className="text-slate-600">Processar &amp; Liberar na Appmax</strong>.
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
                      <td className="py-3 pl-4 pr-2 align-top">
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
                          className="mt-0.5 rounded border-slate-300"
                        />
                      </td>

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

                        <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                          #{s.gatewayOrderId || '—'}
                          {storeName ? ` · ${storeName}` : ''}
                        </p>
                        <p className="text-[10px] text-slate-600 mt-0.5 truncate">
                          {s.orderCreatedAt ? (
                            <>
                              Compra Appmax:{' '}
                              <strong className="font-semibold text-slate-800">
                                {formatDateTimePt(s.orderCreatedAt)}
                              </strong>
                            </>
                          ) : (
                            <span className="text-slate-400">
                              Data Appmax: loja sem API conectada
                            </span>
                          )}
                        </p>

                        <div className="mt-1">
                          {s.appmaxSyncStatus === 'SYNCED' ? (
                            <span className="inline-block text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                              ✓ Liberado Appmax
                            </span>
                          ) : s.appmaxSyncStatus === 'ERROR' ? (
                            <span
                              title={s.appmaxSyncError || 'Erro na API Appmax'}
                              className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded"
                            >
                              <AlertCircle className="w-2.5 h-2.5" />
                              Erro Appmax
                            </span>
                          ) : (
                            <span className="inline-block text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              Pendente
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top min-w-0">
                        <p className="font-medium text-slate-900 truncate">{s.customerName}</p>
                        <p className="text-[11px] text-slate-500 truncate">{s.customerEmail}</p>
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

                      <td className="py-3 px-3 align-top min-w-0">
                        <StatusBadge status={s.currentStatus} lang="pt" />
                        <p className="text-[11px] text-slate-500 mt-1 truncate">
                          {s.shippingModel?.namePt.replace(/\s*\(.*\)/, '') || 'Padrão'} · até{' '}
                          {formatDateTimePt(s.estimatedMax).slice(0, 5)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            disabled={busyShipmentId === s.id}
                            onClick={() => handleQuickToggleOption(s, 'partnerHandoffEnabled')}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                              s.partnerHandoffEnabled
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            +24h: {s.partnerHandoffEnabled ? 'ON' : 'OFF'}
                          </button>
                          <button
                            type="button"
                            disabled={busyShipmentId === s.id}
                            onClick={() => handleQuickToggleOption(s, 'absentRetryEnabled')}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                              s.absentRetryEnabled
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            3 Tent.: {s.absentRetryEnabled ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </td>

                      <td className="py-3 pl-3 pr-4 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {s.gatewayOrderId && s.appmaxSyncStatus !== 'SYNCED' ? (
                            <button
                              type="button"
                              disabled={busyShipmentId === s.id}
                              onClick={() => handlePushSingleAppmax(s)}
                              className="h-7 inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium px-2 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3 h-3" />
                              Liberar
                            </button>
                          ) : nextSt ? (
                            <button
                              type="button"
                              disabled={busyShipmentId === s.id}
                              onClick={() => handleAdvanceStatus(s)}
                              className="h-7 inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium px-2 cursor-pointer disabled:opacity-50"
                            >
                              <span>Avançar</span>
                              <ChevronRight className="w-3 h-3 text-slate-400" />
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => handleCopyLink(s.trackingCode)}
                            title="Copiar link de rastreio"
                            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          <a
                            href={getPublicLink(s.trackingCode)}
                            target="_blank"
                            rel="noreferrer"
                            title="Abrir página pública"
                            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>

                          <Link
                            href={`/admin/rastreios/${s.id}`}
                            className="h-7 inline-flex items-center rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-[11px] font-medium px-2"
                          >
                            Abrir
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
          onClose={() => {
            setShowExportModal(false);
            setExportModalOnlyNew(false);
          }}
          shopifyStoreId="ALL"
          storeLabel="Geral — Todas as Lojas"
          selectedIds={selectedShipmentIds}
          initialDateFrom={dateFrom}
          initialDateTo={dateTo}
          initialOnlyNew={exportModalOnlyNew}
        />
      )}

      {showRestoreProductsModal && (
        <AppmaxRestoreProductsModal
          open={showRestoreProductsModal}
          onClose={() => setShowRestoreProductsModal(false)}
          onRestored={() => {
            loadAccountsAndCatalog();
            loadAppmaxShipments();
          }}
        />
      )}
    </div>
  );
}
