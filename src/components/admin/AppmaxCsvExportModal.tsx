'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  X,
  CheckCircle2,
  Upload,
  Wand2,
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

type MatchKey = 'EMAIL' | 'ORDER_ID' | 'CPF' | 'SHOPIFY_ID' | 'CUSTOM';
type ExportScope = 'SELECTED' | 'ALL' | 'SYNCED_ONLY';
type ModalTab = 'COMPLETE_APPMAX_FILE' | 'DIRECT_EXPORT';

interface CsvChunk {
  filename: string;
  lineCount: number;
  csvContent: string;
}

interface StoreShipmentOption {
  id: string;
  trackingCode: string;
  shopifyStoreId?: string | null;
  shopifyStoreLabel?: string;
  shopifyOrderNumber: string;
  customerName: string;
  customerEmail: string;
  gatewayOrderId: string | null;
  createdAt: string;
}

export function AppmaxCsvExportModal({
  open,
  onClose,
  shopifyStoreId,
  storeLabel,
  selectedIds
}: {
  open: boolean;
  onClose: () => void;
  shopifyStoreId: string;
  storeLabel: string;
  selectedIds: string[];
}) {
  const { toast } = useToast();
  const { stores, realStores } = useAdminStore();
  const [tab, setTab] = useState<ModalTab>('DIRECT_EXPORT');

  // Store filter inside modal ("ALL" = Geral across all connected stores, or a single store ID)
  const [filterStoreId, setFilterStoreId] = useState<string>(shopifyStoreId || 'ALL');

  // Direct Export State
  const [matchKey, setMatchKey] = useState<MatchKey>('EMAIL');
  const [selectedColumns, setSelectedColumns] = useState<ExportColumnKey[]>(DEFAULT_COMPLETE_COLUMNS);
  const [delimiter, setDelimiter] = useState<',' | ';'>(',');
  const [scope, setScope] = useState<ExportScope>(selectedIds.length > 0 ? 'SELECTED' : 'ALL');
  const [days, setDays] = useState<string>('ALL');
  const [includeHeader, setIncludeHeader] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [totalValid, setTotalValid] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [storeBreakdown, setStoreBreakdown] = useState<Array<{ label: string; count: number }>>([]);
  const [sampleLines, setSampleLines] = useState<string[]>([]);
  const [chunks, setChunks] = useState<CsvChunk[]>([]);

  // Complete Downloaded Appmax CSV State
  const [uploadedFilename, setUploadedFilename] = useState<string>('');
  const [appmaxIds, setAppmaxIds] = useState<string[]>([]);
  const [codeByAppmaxId, setCodeByAppmaxId] = useState<Record<string, string>>({});
  const [storeShipments, setStoreShipments] = useState<StoreShipmentOption[]>([]);
  const [matchingBusy, setMatchingBusy] = useState(false);

  const activeStoreLabel = useMemo(() => {
    if (filterStoreId === 'ALL') {
      return realStores.length > 0
        ? `Geral (${realStores.length} lojas conectadas)`
        : 'Geral (Todas as lojas)';
    }
    if (filterStoreId === 'MANUAL') return 'Envios Manuais';
    const found = stores.find((s) => s.id === filterStoreId);
    return found ? found.storeLabel : storeLabel;
  }, [filterStoreId, realStores.length, stores, storeLabel]);

  useEffect(() => {
    if (open) {
      setScope(selectedIds.length > 0 ? 'SELECTED' : 'ALL');
      // If user uses 1 Appmax for multiple stores, default to "ALL" (Geral) unless rows are manually checked
      if (selectedIds.length > 0) {
        setFilterStoreId(shopifyStoreId || 'ALL');
      } else if (realStores.length > 1) {
        setFilterStoreId('ALL');
      } else {
        setFilterStoreId(shopifyStoreId || 'ALL');
      }
    }
  }, [open, selectedIds.length, realStores.length, shopifyStoreId]);

  const toggleColumn = (key: ExportColumnKey) => {
    setSelectedColumns((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      // Keep canonical column ordering from EXPORT_COLUMNS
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
          selectedColumns,
          delimiter,
          scope,
          includeHeader,
          shopifyStoreId: filterStoreId,
          days,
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
    selectedColumns,
    delimiter,
    scope,
    includeHeader,
    filterStoreId,
    days,
    selectedIds,
    toast
  ]);

  useEffect(() => {
    generatePreview();
  }, [generatePreview]);

  const runAppmaxMatch = useCallback(
    async (parsedIds: string[], targetStoreId: string, labelForToast: string) => {
      if (parsedIds.length === 0) return;
      setMatchingBusy(true);
      try {
        const res = await fetch('/api/admin/shipments/export-appmax', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'MATCH_APPMAX_IDS',
            appmaxIds: parsedIds,
            shopifyStoreId: targetStoreId
          })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          const ships: StoreShipmentOption[] = data.shipments || [];
          setStoreShipments(ships);

          const nextMap: Record<string, string> = { ...(data.matchedMap || {}) };
          // For any IDs not matched via raw metadata, pre-suggest sequential newest shipments so rows are ready
          const usedCodes = new Set(Object.values(nextMap));
          let cursor = 0;
          for (const aid of parsedIds) {
            if (!nextMap[aid]) {
              while (cursor < ships.length && usedCodes.has(ships[cursor].trackingCode)) {
                cursor++;
              }
              if (cursor < ships.length) {
                nextMap[aid] = ships[cursor].trackingCode;
                usedCodes.add(ships[cursor].trackingCode);
                cursor++;
              }
            }
          }
          setCodeByAppmaxId(nextMap);
          const exactCount = Object.keys(data.matchedMap || {}).length;
          toast(
            exactCount > 0
              ? `${parsedIds.length} pedido(s) lidos (${exactCount} vinculados automaticamente via Shopify em ${labelForToast})!`
              : `${parsedIds.length} ID(s) lidos da Appmax usando ${labelForToast}! Confira e baixe.`,
            'success'
          );
        }
      } finally {
        setMatchingBusy(false);
      }
    },
    [toast]
  );

  // If user switches store filter after already uploading an Appmax file, re-match against that scope
  useEffect(() => {
    if (open && tab === 'COMPLETE_APPMAX_FILE' && appmaxIds.length > 0) {
      runAppmaxMatch(appmaxIds, filterStoreId, activeStoreLabel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStoreId]);

  const handleUploadAppmaxTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFilename(file.name);
    const text = await file.text();
    const rawLines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsedIds: string[] = [];
    for (const line of rawLines) {
      if (
        line.toLowerCase().includes('primeira coluna') ||
        line.toLowerCase().includes('rastreamento')
      ) {
        continue;
      }
      const firstCol = line.split(',')[0]?.trim().replace(/^"|"$/g, '') || '';
      if (!firstCol || firstCol.toLowerCase().includes('pedido') || firstCol.toLowerCase().includes('id')) {
        continue;
      }
      parsedIds.push(firstCol);
    }

    if (parsedIds.length === 0) {
      toast('Nenhum ID de pedido encontrado nesse CSV da Appmax.', 'error');
      return;
    }

    setAppmaxIds(parsedIds);
    await runAppmaxMatch(parsedIds, filterStoreId, activeStoreLabel);
  };

  const handleDownloadCompletedAppmaxFile = () => {
    const outLines: string[] = [
      '"Incluir ID do pedido, E-mail ou CPF do cliente na primeira coluna",Código de Rastreamento'
    ];
    let filled = 0;
    for (const aid of appmaxIds) {
      const code = (codeByAppmaxId[aid] || '').trim();
      if (code) {
        outLines.push(`${aid},${code}`);
        filled++;
      }
    }
    if (filled === 0) {
      toast('Preencha ao menos 1 código de rastreio antes de baixar.', 'error');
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
    toast(`CSV preenchido (${filled} pedidos) pronto para enviar na Appmax!`, 'success');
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
    toast(`Arquivo ${chunk.filename} (${chunk.lineCount} códigos) baixado!`, 'success');
  };

  const matchKeyLabel =
    matchKey === 'EMAIL'
      ? 'E-mail'
      : matchKey === 'CPF'
        ? 'Documento de identificação'
        : 'ID do pedido';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-slate-900">
                Central CSV Appmax Internacional
              </h2>
              <p className="text-xs text-slate-500">
                Escopo atual: <strong>{activeStoreLabel}</strong> • Padrão Appmax (2 colunas, até 5.000 linhas)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Store Scope Selector (Geral across all connected stores OR filter 1 store) */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-blue-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 shrink-0">
            <Store className="w-3.5 h-3.5 text-blue-700" />
            Lojas incluídas na Appmax:
          </label>
          <select
            value={filterStoreId}
            onChange={(e) => {
              setFilterStoreId(e.target.value);
              if (scope === 'SELECTED') setScope('ALL');
            }}
            className="flex-1 sm:max-w-sm h-8 rounded-lg border border-blue-200 bg-white px-2.5 text-xs font-semibold text-slate-900"
          >
            <option value="ALL">
              Geral — Todas as Lojas Conectadas ({realStores.length} lojas)
            </option>
            {realStores.map((st) => (
              <option key={st.id} value={st.id}>
                Somente Loja: {st.storeLabel} ({st.defaultCountry})
              </option>
            ))}
            <option value="MANUAL">Somente Envios Manuais (Sem loja)</option>
          </select>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-5 pt-3 flex flex-wrap gap-2 border-b border-slate-100 pb-3 shrink-0 bg-slate-50/60">
          <button
            type="button"
            onClick={() => setTab('DIRECT_EXPORT')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              tab === 'DIRECT_EXPORT'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            1. Exportar CSV (Appmax ou Personalizado)
          </button>
          <button
            type="button"
            onClick={() => setTab('COMPLETE_APPMAX_FILE')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              tab === 'COMPLETE_APPMAX_FILE'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            2. Preencher CSV Pendente Baixado da Appmax (IDs 13545...)
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {tab === 'DIRECT_EXPORT' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Formato / O que incluir no CSV
                  </label>
                  <select
                    value={matchKey}
                    onChange={(e) => setMatchKey(e.target.value as MatchKey)}
                    className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
                  >
                    <option value="EMAIL">
                      Appmax 2 colunas: E-mail + Código de Rastreio (Recomendado p/ Appmax)
                    </option>
                    <option value="CPF">
                      Appmax 2 colunas: CPF / Documento + Código de Rastreio
                    </option>
                    <option value="ORDER_ID">
                      Appmax 2 colunas: ID do Pedido + Código de Rastreio
                    </option>
                    <option value="SHOPIFY_ID">
                      Appmax 2 colunas: ID Interno Shopify + Código de Rastreio
                    </option>
                    <option value="CUSTOM">
                      Personalizado / Completo (Escolher colunas: Nome, E-mail, Telefone, ID, Rastreio...)
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quais Guias Incluir
                  </label>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as ExportScope)}
                    className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800"
                  >
                    <option value="ALL">Todos os pedidos ({activeStoreLabel})</option>
                    <option value="SYNCED_ONLY">Apenas já Processados / Sincronizados</option>
                    {selectedIds.length > 0 && (
                      <option value="SELECTED">
                        Apenas selecionados na tabela ({selectedIds.length})
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Período
                  </label>
                  <select
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                    disabled={scope === 'SELECTED'}
                    className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800 disabled:opacity-50"
                  >
                    <option value="ALL">Todo o histórico</option>
                    <option value="10">Últimos 10 dias</option>
                    <option value="30">Últimos 30 dias</option>
                    <option value="1">Hoje (24h)</option>
                  </select>
                </div>
              </div>

              {matchKey === 'CUSTOM' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Escolha as colunas do arquivo ({selectedColumns.length} selecionadas):
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedColumns(ALL_EXPORT_COLUMN_KEYS)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        Completo (Tudo)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedColumns([
                            'orderId',
                            'customerName',
                            'customerEmail',
                            'customerPhone',
                            'trackingCode'
                          ])
                        }
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        Contato + ID + Rastreio
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedColumns(['customerEmail', 'customerPhone', 'trackingCode'])
                        }
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        E-mail + Tel + Rastreio
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedColumns(['trackingCode'])}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-rose-50 text-[11px] font-semibold text-rose-700 cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {EXPORT_COLUMNS.map((col) => {
                      const checked = selectedColumns.includes(col.key);
                      return (
                        <label
                          key={col.key}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer select-none transition-colors ${
                            checked
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 text-xs text-slate-700">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-600">Separador:</span>
                      <button
                        type="button"
                        onClick={() => setDelimiter(',')}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                          delimiter === ','
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        Vírgula (,) Padrão CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => setDelimiter(';')}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                          delimiter === ';'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        Ponto e vírgula (;) Excel BR
                      </button>
                    </div>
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
                {matchKey === 'CUSTOM' ? (
                  <span>Incluir linha de cabeçalho com os nomes das colunas escolhidas</span>
                ) : (
                  <span>
                    Incluir cabeçalho modelo Appmax (
                    <code className="font-mono text-[11px] bg-slate-100 px-1 rounded">
                      &quot;Incluir ID do pedido, E-mail ou CPF do cliente na primeira coluna&quot;,Código de Rastreamento
                    </code>
                    )
                  </span>
                )}
              </label>

              {/* Live Preview */}
              <div className="rounded-xl bg-slate-900 text-slate-100 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-emerald-300">
                    {loading
                      ? 'Gerando prévia...'
                      : `${totalValid} pedido(s) prontos no arquivo${skippedCount > 0 ? ` (${skippedCount} sem este dado)` : ''}`}
                  </span>
                  <span className="text-slate-400 font-mono">
                    {storeBreakdown.length > 0
                      ? storeBreakdown.map((b) => `${b.label}: ${b.count}`).join(' • ')
                      : matchKey === 'CUSTOM'
                        ? `${selectedColumns.length} coluna(s) selecionada(s)`
                        : '2 colunas • máx. 5.000 linhas'}
                  </span>
                </div>
                <pre className="text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
                  {matchKey === 'CUSTOM' && selectedColumns.length === 0
                    ? 'Marque pelo menos 1 coluna acima para gerar o CSV.'
                    : sampleLines.length > 0
                      ? sampleLines.join('\n')
                      : 'Nenhum pedido encontrado para este filtro.'}
                </pre>
              </div>

              {matchKey !== 'CUSTOM' && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    Como enviar agora na tela da Appmax:
                  </p>
                  <p>
                    1. Naquela mesma tela da Appmax, em <strong>&ldquo;Importar por:&rdquo;</strong>, escolha{' '}
                    <strong>{matchKeyLabel}</strong>.<br />
                    2. Anexe o arquivo <code>.csv</code> baixado abaixo e clique em <strong>Enviar</strong> — a Appmax cruza e preenche os pedidos pendentes de todas as lojas selecionadas automaticamente!
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center space-y-2">
                <p className="text-xs font-semibold text-slate-800">
                  Suba o arquivo <code>.csv</code> de pendentes baixado da Appmax (ex.: com IDs <code>135457782</code>...) — vamos pesquisar em <strong>{activeStoreLabel}</strong>
                </p>
                <label className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {matchingBusy ? 'Pesquisando nas lojas...' : 'Selecionar CSV Baixado da Appmax'}
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleUploadAppmaxTemplate}
                    className="hidden"
                  />
                </label>
                {uploadedFilename && (
                  <p className="text-[11px] font-mono text-slate-500">Arquivo: {uploadedFilename}</p>
                )}
              </div>

              {appmaxIds.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      {appmaxIds.length} ID(s) Appmax → Rastreios ({activeStoreLabel}):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, string> = {};
                        appmaxIds.forEach((aid, idx) => {
                          if (storeShipments[idx]) {
                            next[aid] = storeShipments[idx].trackingCode;
                          }
                        });
                        setCodeByAppmaxId(next);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3" />
                      Preencher pelos últimos pedidos
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    {appmaxIds.map((aid) => (
                      <div
                        key={aid}
                        className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-mono font-bold text-slate-900 shrink-0">
                          Appmax #{aid}
                        </span>
                        <select
                          value={codeByAppmaxId[aid] || ''}
                          onChange={(e) =>
                            setCodeByAppmaxId((prev) => ({ ...prev, [aid]: e.target.value }))
                          }
                          className="flex-1 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-mono"
                        >
                          <option value="">-- Selecionar pedido / código --</option>
                          {storeShipments.map((s) => (
                            <option key={s.id} value={s.trackingCode}>
                              {s.trackingCode} — [{s.shopifyStoreLabel || 'Manual'}] {s.shopifyOrderNumber || 'Manual'} ({s.customerName})
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer / Download Buttons */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 px-4 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Fechar
          </button>

          {tab === 'DIRECT_EXPORT' ? (
            chunks.length > 0 ? (
              chunks.map((chunk, idx) => (
                <button
                  key={chunk.filename}
                  type="button"
                  disabled={loading || totalValid === 0}
                  onClick={() => downloadChunk(chunk)}
                  className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  {chunks.length > 1
                    ? `Baixar Parte ${idx + 1} (${chunk.lineCount} linhas)`
                    : matchKey === 'CUSTOM'
                      ? `Baixar CSV Personalizado (${totalValid})`
                      : `Baixar CSV Appmax (${totalValid})`}
                </button>
              ))
            ) : (
              <button
                type="button"
                disabled
                className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 text-white px-4 text-xs font-bold opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Selecione ao menos 1 campo
              </button>
            )
          ) : (
            <button
              type="button"
              disabled={appmaxIds.length === 0}
              onClick={handleDownloadCompletedAppmaxFile}
              className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar CSV Preenchido p/ Appmax ({appmaxIds.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
