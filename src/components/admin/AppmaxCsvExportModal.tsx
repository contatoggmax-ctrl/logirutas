'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  X,
  CheckCircle2,
  Upload,
  Store
} from 'lucide-react';
import { useToast } from '@/components/ui/ToastProvider';
import { useAdminStore } from '@/components/admin/AdminStoreContext';
import {
  ALL_EXPORT_COLUMN_KEYS,
  DEFAULT_COMPLETE_COLUMNS,
  EXPORT_COLUMNS,
  ExportColumnKey
} from '@/lib/constants/exportColumns';

type MatchKey = 'ORDER_ID' | 'EMAIL' | 'CPF' | 'SHOPIFY_ID' | 'CUSTOM';
type ExportScope =
  | 'SELECTED'
  | 'ALL'
  | 'SYNCED_ONLY'
  | 'ONLY_NEW_APPMAX'
  | 'ALREADY_PROCESSED_APPMAX';
type TemplateFilterScope = 'ALL' | 'ONLY_NEW' | 'ONLY_PROCESSED';
type ModalTab = 'DIRECT_EXPORT' | 'COMPLETE_APPMAX_FILE';
type TrackingFormat = 'CODE' | 'LINK' | 'CODE_AND_LINK';
type SortBy =
  | 'NEWEST'
  | 'OLDEST'
  | 'ORDER_ID_ASC'
  | 'ORDER_ID_DESC'
  | 'EMAIL_ASC'
  | 'NAME_ASC';
type TemplateSortBy = 'ORIGINAL' | 'ORDER_ID_ASC' | 'ORDER_ID_DESC' | 'EMAIL_ASC';
type TemplateCol1 = 'ORDER_ID' | 'EMAIL' | 'CPF';

interface CsvChunk {
  filename: string;
  lineCount: number;
  csvContent: string;
}

interface StoreShipmentOption {
  id: string;
  trackingCode: string;
  trackingLink?: string;
  shopifyStoreId?: string | null;
  shopifyStoreLabel?: string;
  shopifyOrderNumber: string;
  customerName: string;
  customerEmail: string;
  customerDocument?: string;
  gatewayOrderId: string | null;
  createdAt: string;
}

export function AppmaxCsvExportModal({
  open,
  onClose,
  shopifyStoreId,
  storeLabel,
  selectedIds,
  initialDateFrom,
  initialDateTo,
  initialOnlyNew
}: {
  open: boolean;
  onClose: () => void;
  shopifyStoreId: string;
  storeLabel: string;
  selectedIds: string[];
  initialDateFrom?: string;
  initialDateTo?: string;
  initialOnlyNew?: boolean;
}) {
  const { toast } = useToast();
  const { stores, realStores } = useAdminStore();
  const [tab, setTab] = useState<ModalTab>('DIRECT_EXPORT');

  const [filterStoreId, setFilterStoreId] = useState<string>(shopifyStoreId || 'ALL');

  // Direct Export State
  const [matchKey, setMatchKey] = useState<MatchKey>('ORDER_ID');
  const [trackingFormat, setTrackingFormat] = useState<TrackingFormat>('CODE');
  const [sortBy, setSortBy] = useState<SortBy>('NEWEST');
  const [selectedColumns, setSelectedColumns] = useState<ExportColumnKey[]>(DEFAULT_COMPLETE_COLUMNS);
  const [delimiter, setDelimiter] = useState<',' | ';'>(',');
  const [scope, setScope] = useState<ExportScope>(
    selectedIds.length > 0 ? 'SELECTED' : initialOnlyNew ? 'ONLY_NEW_APPMAX' : 'ALL'
  );
  const [days, setDays] = useState<string>(
    initialDateFrom || initialDateTo ? 'CUSTOM' : 'ALL'
  );
  const [customDateFrom, setCustomDateFrom] = useState<string>(initialDateFrom || '');
  const [customDateTo, setCustomDateTo] = useState<string>(initialDateTo || '');
  const [includeHeader, setIncludeHeader] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [totalValid, setTotalValid] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [storeBreakdown, setStoreBreakdown] = useState<Array<{ label: string; count: number }>>([]);
  const [sampleLines, setSampleLines] = useState<string[]>([]);
  const [chunks, setChunks] = useState<CsvChunk[]>([]);

  // Tab 2: Complete Uploaded Appmax CSV State (preserves 100% of original lines, including duplicates!)
  const [uploadedFilename, setUploadedFilename] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>('https://www.logirutas.com');
  const [appmaxLineIds, setAppmaxLineIds] = useState<string[]>([]);
  const [csvOnlyWithoutPanel, setCsvOnlyWithoutPanel] = useState<boolean>(true);
  const [templateFilterScope, setTemplateFilterScope] = useState<TemplateFilterScope>(
    initialOnlyNew ? 'ONLY_NEW' : 'ALL'
  );
  const [alreadyProcessedByAppmaxId, setAlreadyProcessedByAppmaxId] = useState<
    Record<string, boolean>
  >({});
  const [codeByAppmaxId, setCodeByAppmaxId] = useState<Record<string, string>>({});
  const [metaByAppmaxId, setMetaByAppmaxId] = useState<
    Record<string, { email: string; cpf: string }>
  >({});
  const [storeShipments, setStoreShipments] = useState<StoreShipmentOption[]>([]);
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [templateCol1, setTemplateCol1] = useState<TemplateCol1>('ORDER_ID');
  const [templateTrackingFormat, setTemplateTrackingFormat] = useState<TrackingFormat>('CODE');
  const [templateSortBy, setTemplateSortBy] = useState<TemplateSortBy>('ORIGINAL');

  const uniqueAppmaxIds = useMemo(() => Array.from(new Set(appmaxLineIds)), [appmaxLineIds]);
  const duplicateTemplateLineCount = appmaxLineIds.length - uniqueAppmaxIds.length;

  const activeStoreLabel = useMemo(() => {
    if (filterStoreId === 'ALL') {
      return realStores.length > 0
        ? `Geral (${realStores.length} lojas + Appmax)`
        : 'Geral (Todas as lojas)';
    }
    if (filterStoreId === 'MANUAL') return 'Appmax / Manuais';
    const found = stores.find((s) => s.id === filterStoreId);
    return found ? found.storeLabel : storeLabel;
  }, [filterStoreId, realStores.length, stores, storeLabel]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const orig = window.location.origin;
      if (!orig.includes('.vercel.app') && !orig.includes('localhost:')) {
        setBaseUrl(orig === 'https://logirutas.com' ? 'https://www.logirutas.com' : orig);
      }
    }
  }, []);

  useEffect(() => {
    if (open) {
      setScope(
        selectedIds.length > 0 ? 'SELECTED' : initialOnlyNew ? 'ONLY_NEW_APPMAX' : 'ALL'
      );
      if (initialDateFrom || initialDateTo) {
        setDays('CUSTOM');
        setCustomDateFrom(initialDateFrom || '');
        setCustomDateTo(initialDateTo || '');
      }
      if (initialOnlyNew !== undefined) {
        setTemplateFilterScope(initialOnlyNew ? 'ONLY_NEW' : 'ALL');
      }
      if (selectedIds.length > 0) {
        setFilterStoreId(shopifyStoreId || 'ALL');
      } else if (realStores.length > 1) {
        setFilterStoreId('ALL');
      } else {
        setFilterStoreId(shopifyStoreId || 'ALL');
      }
    }
  }, [
    open,
    selectedIds.length,
    realStores.length,
    shopifyStoreId,
    initialDateFrom,
    initialDateTo,
    initialOnlyNew
  ]);

  const toggleColumn = (key: ExportColumnKey) => {
    setSelectedColumns((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      return EXPORT_COLUMNS.map((c) => c.key).filter((k) => k === key || prev.includes(k));
    });
  };

  const generatePreview = useCallback(async () => {
    if (!open || tab !== 'DIRECT_EXPORT') return;
    if (matchKey === 'CUSTOM' && selectedColumns.length === 0) {
      setTotalValid(0);
      setSampleLines([]);
      setChunks([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/shipments/export-appmax', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchKey,
          trackingFormat,
          sortBy,
          selectedColumns,
          delimiter,
          scope,
          includeHeader,
          shopifyStoreId: filterStoreId,
          days,
          dateFrom: days === 'CUSTOM' ? customDateFrom : undefined,
          dateTo: days === 'CUSTOM' ? customDateTo : undefined,
          shipmentIds: selectedIds
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTotalValid(data.totalValid || 0);
        setSkippedCount(data.skippedCount || 0);
        setStoreBreakdown(data.storeBreakdown || []);
        setSampleLines(data.sampleLines || []);
        setChunks(data.chunks || []);
      } else {
        toast(data.error || 'Erro ao preparar CSV.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [
    open,
    tab,
    matchKey,
    trackingFormat,
    sortBy,
    selectedColumns,
    delimiter,
    scope,
    includeHeader,
    filterStoreId,
    days,
    customDateFrom,
    customDateTo,
    selectedIds,
    toast
  ]);

  useEffect(() => {
    generatePreview();
  }, [generatePreview]);

  const runAppmaxMatch = useCallback(
    async (lineIds: string[], targetStoreId: string, csvOnly: boolean) => {
      const uniqueIds = Array.from(new Set(lineIds));
      if (uniqueIds.length === 0) return;
      setMatchingBusy(true);
      try {
        if (csvOnly) {
          const selectedStore = stores.find((s) => s.id === targetStoreId);
          const res = await fetch('/api/admin/appmax/csv-fast', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'GENERATE_CSV_ONLY',
              orderIds: uniqueIds,
              countryCode: selectedStore?.defaultCountry || 'AR'
            })
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            const rawMap: Record<
              string,
              {
                code: string;
                customerEmail: string;
                customerDocument: string;
                appmaxSynced?: boolean;
                source?: 'PANEL' | 'CSV_CACHE' | 'NEW_CSV_ONLY';
              }
            > = data.codeMap || {};
            const nextCodes: Record<string, string> = {};
            const nextMeta: Record<string, { email: string; cpf: string }> = {};
            const nextAlready: Record<string, boolean> = {};
            for (const [oid, v] of Object.entries(rawMap)) {
              nextCodes[oid] = v.code;
              nextMeta[oid] = {
                email: v.customerEmail || '',
                cpf: v.customerDocument || ''
              };
              nextAlready[oid] = Boolean(v.source === 'PANEL' || v.appmaxSynced);
            }
            setCodeByAppmaxId(nextCodes);
            setMetaByAppmaxId(nextMeta);
            setAlreadyProcessedByAppmaxId(nextAlready);
            toast(
              `${lineIds.length} linha(s) do CSV prontas (${uniqueIds.length} pedido(s) único(s), sem processar no painel)!`,
              'success'
            );
          }
          return;
        }

        // First check which orders were ALREADY processed in panel / synced to Appmax before generating missing ones
        const dupRes = await fetch('/api/admin/appmax/csv-fast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'CHECK_DUPLICATES',
            orderIds: uniqueIds
          })
        });
        const dupData = await dupRes.json().catch(() => ({}));
        const nextAlready: Record<string, boolean> = {};
        if (dupData?.existingInPanel) {
          for (const oid of Object.keys(dupData.existingInPanel)) {
            nextAlready[oid] = true;
          }
        }
        setAlreadyProcessedByAppmaxId(nextAlready);

        // Process only unique IDs (duplicates in the CSV and orders already in the panel are never created twice!)
        const res = await fetch('/api/admin/shipments/export-appmax', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'MATCH_APPMAX_IDS',
            appmaxIds: uniqueIds,
            shopifyStoreId: targetStoreId,
            autoGenerateMissing: true
          })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          if (data.baseUrl) setBaseUrl(data.baseUrl);
          const ships: StoreShipmentOption[] = data.shipments || [];
          setStoreShipments(ships);
          setCodeByAppmaxId(data.matchedMap || {});
          toast(
            `${lineIds.length} linha(s) prontas no CSV (${
              data.autoGeneratedCount > 0
                ? `${data.autoGeneratedCount} novo(s) criados no painel, já existentes reaproveitados`
                : 'todos reaproveitados sem duplicar no painel'
            })!`,
            'success'
          );
        }
      } finally {
        setMatchingBusy(false);
      }
    },
    [stores, toast]
  );

  useEffect(() => {
    if (open && tab === 'COMPLETE_APPMAX_FILE' && appmaxLineIds.length > 0) {
      runAppmaxMatch(appmaxLineIds, filterStoreId, csvOnlyWithoutPanel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStoreId, csvOnlyWithoutPanel]);

  const handleUploadAppmaxTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFilename(file.name);
    const text = await file.text();

    // Preserve 100% of lines in exact order (including duplicate order IDs sent by Appmax!)
    const parsedLineIds = text
      .split(/[\s,;|\n"']+/)
      .map((x) => x.trim().replace(/^#/, ''))
      .filter((x) => /^\d{5,15}$/.test(x));

    if (parsedLineIds.length === 0) {
      toast('Nenhum ID numérico de pedido encontrado nesse CSV.', 'error');
      return;
    }

    setAppmaxLineIds(parsedLineIds);
    await runAppmaxMatch(parsedLineIds, filterStoreId, csvOnlyWithoutPanel);
    e.target.value = '';
  };

  const shipmentByCode = useMemo(
    () => new Map(storeShipments.map((s) => [s.trackingCode, s])),
    [storeShipments]
  );

  const activeTemplateLineIds = useMemo(() => {
    if (templateFilterScope === 'ONLY_NEW') {
      return appmaxLineIds.filter((aid) => !alreadyProcessedByAppmaxId[aid]);
    }
    if (templateFilterScope === 'ONLY_PROCESSED') {
      return appmaxLineIds.filter((aid) => Boolean(alreadyProcessedByAppmaxId[aid]));
    }
    return appmaxLineIds;
  }, [appmaxLineIds, templateFilterScope, alreadyProcessedByAppmaxId]);

  const handleDownloadCompletedAppmaxFile = () => {
    if (activeTemplateLineIds.length === 0) {
      toast(
        templateFilterScope === 'ONLY_PROCESSED'
          ? 'Nenhum pedido desta lista foi processado anteriormente ainda!'
          : 'Nenhum pedido novo pendente neste arquivo (todos já foram processados/enviados anteriormente)!',
        'info'
      );
      return;
    }

    const rows = activeTemplateLineIds.map((aid, idx) => {
      const code = (codeByAppmaxId[aid] || '').trim();
      const ship = code ? shipmentByCode.get(code) : undefined;
      const meta = metaByAppmaxId[aid];
      const email = ship?.customerEmail || meta?.email || '';
      const cpf = ship?.customerDocument || meta?.cpf || '';
      const link = code ? `${baseUrl.replace(/\/$/, '')}/track/${code}` : '';
      return { idx, aid, code, link, email, cpf };
    });

    rows.sort((a, b) => {
      if (templateSortBy === 'ORDER_ID_ASC') return Number(a.aid) - Number(b.aid);
      if (templateSortBy === 'ORDER_ID_DESC') return Number(b.aid) - Number(a.aid);
      if (templateSortBy === 'EMAIL_ASC') {
        return (a.email || a.aid).localeCompare(b.email || b.aid);
      }
      return a.idx - b.idx;
    });

    const header =
      templateTrackingFormat === 'CODE_AND_LINK'
        ? '"Incluir ID do pedido, E-mail ou CPF do cliente na primeira coluna",Código de Rastreamento,Link de Rastreamento'
        : '"Incluir ID do pedido, E-mail ou CPF do cliente na primeira coluna",Código de Rastreamento';

    const outLines: string[] = includeHeader ? [header] : [];
    let filled = 0;

    for (const r of rows) {
      if (!r.code) continue;
      const col1 =
        templateCol1 === 'EMAIL'
          ? r.email || r.aid
          : templateCol1 === 'CPF'
            ? r.cpf || r.aid
            : r.aid;
      const col2 =
        templateTrackingFormat === 'LINK'
          ? r.link
          : templateTrackingFormat === 'CODE_AND_LINK'
            ? `${r.code},${r.link}`
            : r.code;
      outLines.push(`${col1},${col2}`);
      filled++;
    }

    if (filled === 0) {
      toast('Nenhum código disponível para exportar.', 'error');
      return;
    }

    const csvContent = outLines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const outName = uploadedFilename
      ? uploadedFilename.replace(/\.csv$/i, '-preenchido.csv')
      : 'appmax-tracking-codes-preenchido.csv';
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`CSV baixado com todos os ${filled} pedido(s)!`, 'success');
  };

  if (!open) return null;

  const downloadChunk = (chunk: CsvChunk) => {
    const blob = new Blob([chunk.csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = chunk.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`Arquivo ${chunk.filename} (${chunk.lineCount} linhas) baixado!`, 'success');
  };

  const matchKeyLabel =
    matchKey === 'EMAIL'
      ? 'E-mail'
      : matchKey === 'CPF'
        ? 'Documento de identificação'
        : 'ID do pedido';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-semibold text-sm text-slate-900">Exportar CSV de Rastreios</h2>
              <p className="text-xs text-slate-500">Escopo: {activeStoreLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Store Scope */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <Store className="w-3.5 h-3.5 text-slate-500" />
            Filtrar origem:
          </label>
          <select
            value={filterStoreId}
            onChange={(e) => {
              setFilterStoreId(e.target.value);
              if (scope === 'SELECTED') setScope('ALL');
            }}
            className="flex-1 sm:max-w-sm h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
          >
            <option value="ALL">Geral — Todas as Lojas &amp; Appmax</option>
            {realStores.map((st) => (
              <option key={st.id} value={st.id}>
                Shopify: {st.storeLabel} ({st.defaultCountry})
              </option>
            ))}
            <option value="MANUAL">Somente Appmax / Manuais</option>
          </select>
        </div>

        {/* Tabs */}
        <div className="px-5 py-2.5 flex flex-wrap gap-2 border-b border-slate-200 shrink-0 bg-white">
          <button
            type="button"
            onClick={() => setTab('DIRECT_EXPORT')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold border cursor-pointer ${
              tab === 'DIRECT_EXPORT'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            1. Exportar Guias do Painel
          </button>
          <button
            type="button"
            onClick={() => setTab('COMPLETE_APPMAX_FILE')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold border cursor-pointer ${
              tab === 'COMPLETE_APPMAX_FILE'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            2. Preencher CSV Pendente da Appmax (100% das Linhas)
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {tab === 'DIRECT_EXPORT' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    1ª Coluna (Identificar pedido por)
                  </label>
                  <select
                    value={matchKey}
                    onChange={(e) => setMatchKey(e.target.value as MatchKey)}
                    className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                  >
                    <option value="ORDER_ID">ID do Pedido (Appmax / Loja)</option>
                    <option value="EMAIL">E-mail do Cliente</option>
                    <option value="CPF">CPF / Documento (sem máscara)</option>
                    <option value="SHOPIFY_ID">ID Interno Shopify</option>
                    <option value="CUSTOM">Personalizado (Escolher várias colunas)</option>
                  </select>
                </div>

                {matchKey !== 'CUSTOM' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      2ª Coluna (Entregar código ou link)
                    </label>
                    <select
                      value={trackingFormat}
                      onChange={(e) => setTrackingFormat(e.target.value as TrackingFormat)}
                      className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                    >
                      <option value="CODE">Código de Rastreio (ex: ARWRYH3490)</option>
                      <option value="LINK">Link de Rastreio (https://.../track/...)</option>
                      <option value="CODE_AND_LINK">Código + Link (separados)</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ordenar lista por
                  </label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortBy)}
                    className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                  >
                    <option value="NEWEST">Data (Mais recentes primeiro)</option>
                    <option value="OLDEST">Data (Mais antigos primeiro)</option>
                    <option value="ORDER_ID_DESC">ID do Pedido (Maior → Menor)</option>
                    <option value="ORDER_ID_ASC">ID do Pedido (Menor → Maior)</option>
                    <option value="EMAIL_ASC">E-mail do Cliente (A → Z)</option>
                    <option value="NAME_ASC">Nome do Cliente (A → Z)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Alcance
                    </label>
                    <select
                      value={scope}
                      onChange={(e) => setScope(e.target.value as ExportScope)}
                      className="w-full h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800"
                    >
                      <option value="ALL">Todas</option>
                      <option value="ALREADY_PROCESSED_APPMAX">
                        Apenas Já Processados / Liberados na Appmax
                      </option>
                      <option value="SYNCED_ONLY">Apenas Já Processados (Shopify / Manual)</option>
                      <option value="ONLY_NEW_APPMAX">
                        Apenas Novos (não enviados p/ Appmax)
                      </option>
                      {selectedIds.length > 0 && (
                        <option value="SELECTED">Selecionadas ({selectedIds.length})</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Período
                    </label>
                    <select
                      value={days}
                      onChange={(e) => setDays(e.target.value)}
                      disabled={scope === 'SELECTED'}
                      className="w-full h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800 disabled:opacity-50"
                    >
                      <option value="ALL">Tudo</option>
                      <option value="CUSTOM">Por Datas (Dia X até Dia Y)</option>
                      <option value="30">30 dias</option>
                      <option value="10">10 dias</option>
                      <option value="1">Hoje</option>
                    </select>
                  </div>
                </div>
              </div>

              {days === 'CUSTOM' && scope !== 'SELECTED' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Do dia (Data Inicial)
                    </label>
                    <input
                      type="date"
                      value={customDateFrom}
                      onChange={(e) => setCustomDateFrom(e.target.value)}
                      className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Até o dia (Data Final)
                    </label>
                    <input
                      type="date"
                      value={customDateTo}
                      onChange={(e) => setCustomDateTo(e.target.value)}
                      className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
                    />
                  </div>
                </div>
              )}

              {matchKey === 'CUSTOM' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Colunas ({selectedColumns.length}):
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedColumns(ALL_EXPORT_COLUMN_KEYS)}
                        className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-700 cursor-pointer"
                      >
                        Todas
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedColumns([
                            'orderId',
                            'customerName',
                            'customerEmail',
                            'trackingCode',
                            'trackingLink'
                          ])
                        }
                        className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-700 cursor-pointer"
                      >
                        ID + Cliente + Código + Link
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedColumns(['trackingCode'])}
                        className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-rose-700 cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {EXPORT_COLUMNS.map((col) => {
                      const checked = selectedColumns.includes(col.key);
                      return (
                        <label
                          key={col.key}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-medium cursor-pointer select-none ${
                            checked
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleColumn(col.key)}
                            className="sr-only"
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-slate-200 text-xs">
                    <span className="text-[11px] text-slate-600">Separador:</span>
                    <button
                      type="button"
                      onClick={() => setDelimiter(',')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                        delimiter === ','
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      Vírgula (,)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDelimiter(';')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                        delimiter === ';'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      Ponto e vírgula (;)
                    </button>
                  </div>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHeader}
                  onChange={(e) => setIncludeHeader(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Incluir linha de cabeçalho no CSV</span>
              </label>

              {/* Live Preview */}
              <div className="rounded-lg bg-slate-900 text-slate-100 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-emerald-300">
                    {loading
                      ? 'Gerando prévia...'
                      : `${totalValid} linha(s) prontas no CSV${
                          skippedCount > 0 ? ` (${skippedCount} sem este identificador)` : ''
                        }`}
                  </span>
                  <span className="text-slate-400 font-mono">
                    {storeBreakdown.map((b) => `${b.label}: ${b.count}`).join(' • ')}
                  </span>
                </div>
                <pre className="text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
                  {sampleLines.length > 0
                    ? sampleLines.join('\n')
                    : 'Nenhum pedido encontrado para este filtro.'}
                </pre>
              </div>

              {matchKey !== 'CUSTOM' && trackingFormat === 'CODE' && (
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Na tela da Appmax, selecione <strong>Importar por: {matchKeyLabel}</strong> e envie este arquivo.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={csvOnlyWithoutPanel}
                      onChange={(e) => setCsvOnlyWithoutPanel(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>
                      Apenas baixar arquivo CSV (não processar pedidos novos no painel)
                    </span>
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Mantém linhas repetidas exigidas pela Appmax
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-slate-700">Filtrar linhas do CSV:</span>
                  <select
                    value={templateFilterScope}
                    onChange={(e) => setTemplateFilterScope(e.target.value as TemplateFilterScope)}
                    className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
                  >
                    <option value="ALL">Todos os pedidos da lista enviada</option>
                    <option value="ONLY_NEW">
                      Apenas NOVOS (excluir já processados/enviados)
                    </option>
                    <option value="ONLY_PROCESSED">
                      Apenas JÁ PROCESSADOS desta lista
                    </option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center space-y-2">
                <p className="text-xs font-medium text-slate-700">
                  Suba o CSV de pendentes da Appmax — o arquivo é devolvido exatamente com as mesmas linhas que a Appmax pediu, sem processar nenhum pedido 2x.
                </p>
                <label className="inline-flex items-center gap-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {matchingBusy ? 'Preenchendo CSV...' : 'Selecionar CSV da Appmax'}
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleUploadAppmaxTemplate}
                    className="hidden"
                  />
                </label>
                {uploadedFilename && (
                  <p className="text-[11px] font-mono text-slate-500">{uploadedFilename}</p>
                )}
              </div>

              {appmaxLineIds.length > 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        1ª Coluna
                      </label>
                      <select
                        value={templateCol1}
                        onChange={(e) => setTemplateCol1(e.target.value as TemplateCol1)}
                        className="w-full h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
                      >
                        <option value="ORDER_ID">ID do Pedido</option>
                        <option value="EMAIL">E-mail (ou ID se vazio)</option>
                        <option value="CPF">CPF / Doc (ou ID se vazio)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        2ª Coluna (Entregar)
                      </label>
                      <select
                        value={templateTrackingFormat}
                        onChange={(e) =>
                          setTemplateTrackingFormat(e.target.value as TrackingFormat)
                        }
                        className="w-full h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
                      >
                        <option value="CODE">Código de Rastreio</option>
                        <option value="LINK">Link de Rastreio</option>
                        <option value="CODE_AND_LINK">Código + Link</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Ordem da Lista
                      </label>
                      <select
                        value={templateSortBy}
                        onChange={(e) => setTemplateSortBy(e.target.value as TemplateSortBy)}
                        className="w-full h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
                      >
                        <option value="ORIGINAL">Ordem Original do CSV</option>
                        <option value="ORDER_ID_DESC">ID (Maior → Menor)</option>
                        <option value="ORDER_ID_ASC">ID (Menor → Maior)</option>
                        <option value="EMAIL_ASC">E-mail (A → Z)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      {activeTemplateLineIds.filter((id) => Boolean(codeByAppmaxId[id])).length} de{' '}
                      {activeTemplateLineIds.length} linha(s) prontas para baixar
                      {templateFilterScope === 'ONLY_NEW' &&
                      appmaxLineIds.length > activeTemplateLineIds.length
                        ? ` (${appmaxLineIds.length - activeTemplateLineIds.length} já processadas antes ocultadas)`
                        : templateFilterScope === 'ONLY_PROCESSED'
                          ? ` (somente pedidos já processados da lista)`
                          : duplicateTemplateLineCount > 0
                          ? ` (${uniqueAppmaxIds.length} pedidos únicos • ${duplicateTemplateLineCount} repetidas mantidas no CSV)`
                          : ''}
                      :
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeHeader}
                        onChange={(e) => setIncludeHeader(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Com cabeçalho</span>
                    </label>
                  </div>

                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                    {activeTemplateLineIds.map((aid, lineIdx) => {
                      const code = codeByAppmaxId[aid] || '';
                      return (
                        <div
                          key={`${aid}-${lineIdx}`}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-mono font-semibold text-slate-900">
                            #{aid}{' '}
                            <span className="text-[10px] font-normal text-slate-400">
                              (linha {lineIdx + 1})
                            </span>
                          </span>
                          <span className="font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            {templateTrackingFormat === 'LINK' && code
                              ? `${baseUrl.replace(/\/$/, '')}/track/${code}`
                              : code || 'Gerando...'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-3.5 text-xs font-medium text-slate-700 cursor-pointer"
          >
            Fechar
          </button>

          {tab === 'DIRECT_EXPORT' ? (
            chunks.map((chunk, idx) => (
              <button
                key={chunk.filename}
                type="button"
                disabled={loading || totalValid === 0}
                onClick={() => downloadChunk(chunk)}
                className="h-8 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white px-4 text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                {chunks.length > 1
                  ? `Baixar Parte ${idx + 1} (${chunk.lineCount})`
                  : `Baixar CSV (${totalValid})`}
              </button>
            ))
          ) : (
            <button
              type="button"
              disabled={activeTemplateLineIds.length === 0 || matchingBusy}
              onClick={handleDownloadCompletedAppmaxFile}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              {templateFilterScope === 'ONLY_NEW'
                ? 'Baixar Apenas Novos'
                : templateFilterScope === 'ONLY_PROCESSED'
                  ? 'Baixar Já Processados'
                  : 'Baixar CSV Completo'} (
              {activeTemplateLineIds.filter((id) => Boolean(codeByAppmaxId[id])).length}/
              {activeTemplateLineIds.length} linhas)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
