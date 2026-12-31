'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Upload,
  X,
  Calendar,
  AlertTriangle
} from 'lucide-react';
import { Product } from '@/lib/types';
import { useToast } from '@/components/ui/ToastProvider';

interface CsvProductHint {
  email?: string;
  customerName?: string;
  productName: string;
  variantLabel?: string | null;
  quantity?: number;
  sku?: string | null;
  storeLabel?: string | null;
}

interface MatchedOrderItem {
  shipmentId: string;
  orderRef: string;
  trackingCode: string;
  customerName: string;
  customerEmail: string;
  orderDateKey: string;
  currentProduct: string;
  detectedProductName: string;
  detectedVariant: string | null;
  detectedQuantity: number;
  detectedImageUrl: string | null;
  detectedSku: string | null;
  sourceLabel: string;
  needsUpdate: boolean;
}

interface UnmatchedDateGroup {
  dateKey: string;
  totalOrders: number;
  taladroCount: number;
  currentProductsSummary: string;
  sampleCustomers: string[];
  shipmentIds: string[];
}

interface StoreScanItem {
  storeLabel: string;
  shopDomain: string;
  status: 'ok' | 'offline';
  ordersFound: number;
  note?: string;
}

/**
 * Full RFC-4180 CSV parser supporting quoted multi-line cells (such as Shopify's Note Attributes).
 */
function parseRfc4180Csv(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function extractHintsFromShopifyCsv(text: string, fallbackFileLabel: string): CsvProductHint[] {
  const matrix = parseRfc4180Csv(text);
  if (matrix.length < 2) return [];

  const header = matrix[0].map((h) => h.trim().toLowerCase());
  const idxEmail = header.findIndex((h) => h === 'email' || h === 'customer email');
  const idxLineName = header.findIndex(
    (h) => h === 'lineitem name' || h === 'product' || h === 'produto' || h === 'produtos'
  );
  const idxLineQty = header.findIndex((h) => h === 'lineitem quantity' || h === 'quantity');
  const idxSku = header.findIndex((h) => h === 'lineitem sku' || h === 'sku');
  const idxVendor = header.findIndex((h) => h === 'vendor' || h === 'loja');
  const idxShipName = header.findIndex((h) => h === 'shipping name' || h === 'cliente');
  const idxBillName = header.findIndex((h) => h === 'billing name');

  if (idxLineName < 0) return [];

  const hints: CsvProductHint[] = [];
  let lastOrderEmail = '';
  let lastCustomerName = '';

  for (let r = 1; r < matrix.length; r++) {
    const cols = matrix[r];
    if (!cols || cols.length <= idxLineName) continue;

    const rowEmail = idxEmail >= 0 ? (cols[idxEmail] || '').trim() : '';
    const rowName =
      (idxShipName >= 0 ? (cols[idxShipName] || '').trim() : '') ||
      (idxBillName >= 0 ? (cols[idxBillName] || '').trim() : '');

    if (rowEmail) lastOrderEmail = rowEmail;
    if (rowName) lastCustomerName = rowName;

    const lineTitle = (cols[idxLineName] || '').trim();
    if (!lineTitle) continue;

    const qty = idxLineQty >= 0 ? Math.max(1, Number(cols[idxLineQty]) || 1) : 1;
    const sku = idxSku >= 0 ? (cols[idxSku] || '').trim() || null : null;
    const vendor =
      idxVendor >= 0 && (cols[idxVendor] || '').trim()
        ? (cols[idxVendor] || '').trim()
        : fallbackFileLabel;

    hints.push({
      email: rowEmail || lastOrderEmail,
      customerName: rowName || lastCustomerName,
      productName: lineTitle,
      quantity: qty,
      sku,
      storeLabel: vendor
    });
  }

  return hints;
}

function formatDateKeyPt(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

export function AppmaxRestoreProductsModal({
  open,
  onClose,
  onRestored
}: {
  open: boolean;
  onClose: () => void;
  onRestored: () => void;
}) {
  const { toast } = useToast();

  const [scanning, setScanning] = useState(false);
  const [applyingMatched, setApplyingMatched] = useState(false);
  const [applyingDates, setApplyingDates] = useState(false);

  const [csvHints, setCsvHints] = useState<CsvProductHint[]>([]);
  const [uploadedCsvNames, setUploadedCsvNames] = useState<string[]>([]);
  const [clearTaladroDefault, setClearTaladroDefault] = useState<boolean>(true);

  const [totalScanned, setTotalScanned] = useState(0);
  const [totalCurrentlyTaladro, setTotalCurrentlyTaladro] = useState(0);
  const [storeScanSummary, setStoreScanSummary] = useState<StoreScanItem[]>([]);
  const [matchedOrders, setMatchedOrders] = useState<MatchedOrderItem[]>([]);
  const [unmatchedDateGroups, setUnmatchedDateGroups] = useState<UnmatchedDateGroup[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);

  // Date-group bulk assignment state
  const [checkedDateKeys, setCheckedDateKeys] = useState<string[]>([]);
  const [dateProductId, setDateProductId] = useState<string>('NEW');
  const [dateCustomName, setDateCustomName] = useState<string>('');
  const [dateVariantLabel, setDateVariantLabel] = useState<string>('');

  const runScan = useCallback(
    async (hintsOverride?: CsvProductHint[]) => {
      setScanning(true);
      try {
        const activeHints = hintsOverride !== undefined ? hintsOverride : csvHints;
        const res = await fetch('/api/admin/appmax/restore-products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'SCAN',
            csvEntries: activeHints
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          toast(data.error || 'Falha ao escanear cache de produtos.', 'error');
          return;
        }
        setTotalScanned(Number(data.totalScanned || 0));
        setTotalCurrentlyTaladro(Number(data.totalCurrentlyTaladro || 0));
        setStoreScanSummary(data.storeScanSummary || []);
        setMatchedOrders(data.matchedOrders || []);
        const groups: UnmatchedDateGroup[] = data.unmatchedDateGroups || [];
        setUnmatchedDateGroups(groups);
        const prods: Product[] = data.catalogProducts || [];
        setCatalogProducts(prods);
        if (prods.length > 0 && dateProductId === 'NEW' && !dateCustomName) {
          setDateProductId(prods[0].id);
        }
        setCheckedDateKeys(
          groups.filter((g) => g.taladroCount > 0).map((g) => g.dateKey)
        );
      } finally {
        setScanning(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [csvHints, toast]
  );

  useEffect(() => {
    if (open) {
      runScan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleUploadShopifyCsvs = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const nextHints = [...csvHints];
    const nextNames = [...uploadedCsvNames];
    let addedCount = 0;

    for (const file of files) {
      const text = await file.text();
      const shortLabel = file.name.replace(/\.csv$/i, '');
      const extracted = extractHintsFromShopifyCsv(text, shortLabel);
      if (extracted.length > 0) {
        nextHints.push(...extracted);
        if (!nextNames.includes(file.name)) nextNames.push(file.name);
        addedCount += extracted.length;
      }
    }

    e.target.value = '';

    if (addedCount === 0) {
      toast(
        'Nenhuma coluna "Lineitem name" encontrada nesse CSV. Exporte o CSV de Pedidos da Shopify.',
        'error'
      );
      return;
    }

    setCsvHints(nextHints);
    setUploadedCsvNames(nextNames);
    toast(`${addedCount} item(ns) lidos do CSV da Shopify! Cruzando e-mails...`, 'info');
    await runScan(nextHints);
  };

  const pendingMatchedOrders = useMemo(
    () => matchedOrders.filter((m) => m.needsUpdate),
    [matchedOrders]
  );

  const handleRestoreMatched = async (applyAllMatched = false) => {
    const targets = applyAllMatched ? matchedOrders : pendingMatchedOrders;
    if (targets.length === 0) {
      toast('Todos os pedidos encontrados no cache já estão com o produto correto!', 'info');
      return;
    }

    setApplyingMatched(true);
    try {
      const res = await fetch('/api/admin/appmax/restore-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'APPLY',
          mode: 'RESTORE_MATCHED',
          clearTaladroDefault,
          matches: targets.map((t) => ({
            shipmentId: t.shipmentId,
            productName: t.detectedProductName,
            variantLabel: t.detectedVariant,
            quantity: t.detectedQuantity,
            imageUrl: t.detectedImageUrl,
            sku: t.detectedSku
          }))
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast(data.error || 'Erro ao restaurar produtos.', 'error');
        return;
      }
      toast(
        `${data.updatedCount} rastreio(s) restaurados com o produto real da Shopify (sem mudar nenhum código)!`,
        'success'
      );
      onRestored();
      await runScan();
    } finally {
      setApplyingMatched(false);
    }
  };

  const selectedUnmatchedShipmentIds = useMemo(() => {
    const set = new Set(checkedDateKeys);
    const ids: string[] = [];
    for (const g of unmatchedDateGroups) {
      if (set.has(g.dateKey)) {
        ids.push(...g.shipmentIds);
      }
    }
    return ids;
  }, [checkedDateKeys, unmatchedDateGroups]);

  const handleApplyToCheckedDates = async () => {
    if (selectedUnmatchedShipmentIds.length === 0) {
      toast('Marque ao menos uma data na lista abaixo.', 'error');
      return;
    }
    if (dateProductId === 'NEW' && !dateCustomName.trim()) {
      toast('Digite o nome do produto em espanhol para essas datas.', 'error');
      return;
    }

    setApplyingDates(true);
    try {
      const res = await fetch('/api/admin/appmax/restore-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'APPLY',
          mode: 'ASSIGN_BY_SHIPMENT_IDS',
          clearTaladroDefault,
          shipmentIds: selectedUnmatchedShipmentIds,
          productId: dateProductId,
          customProductNameEs: dateProductId === 'NEW' ? dateCustomName.trim() : undefined,
          variantLabel: dateVariantLabel.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast(data.error || 'Erro ao atualizar produtos das datas selecionadas.', 'error');
        return;
      }
      toast(
        `${data.updatedCount} rastreio(s) atualizados nas datas selecionadas (códigos mantidos)!`,
        'success'
      );
      setDateCustomName('');
      onRestored();
      await runScan();
    } finally {
      setApplyingDates(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-900 text-white">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold">
                Restaurar Produtos Reais nos Rastreios (Cache Shopify + CSV + Datas)
              </h2>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Substitui o &quot;Set Taladro&quot; pelo produto real de cada cliente mantendo 100% dos
              códigos de rastreio já enviados para a Appmax.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {/* Top Metrics & Shopify CSV Dropzone */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Total de Guias Escaneadas</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5">
                {scanning ? '...' : totalScanned}
              </div>
              <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                {totalCurrentlyTaladro} atualmente com &quot;Set Taladro&quot;
              </div>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-[11px] text-emerald-800 font-medium">
                Produto Real Encontrado no Cache
              </div>
              <div className="text-lg font-bold text-emerald-950 mt-0.5">
                {scanning ? '...' : matchedOrders.length} pedido(s)
              </div>
              <div className="text-[11px] text-emerald-700 mt-0.5">
                {pendingMatchedOrders.length} prontos p/ corrigir em 1 clique
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-col justify-between">
              <div className="text-[11px] font-semibold text-slate-800">
                Tem CSV exportado da Shopify?
              </div>
              <p className="text-[11px] text-slate-500 my-1">
                Suba o CSV da Mochildade (ou outras lojas) para cruzar pelo e-mail:
              </p>
              <label className="inline-flex items-center justify-center gap-1.5 h-8 rounded-md bg-slate-900 hover:bg-slate-800 text-white px-3 text-xs font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Subir CSV(s) de Pedidos Shopify</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  multiple
                  onChange={handleUploadShopifyCsvs}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Connected Stores & Uploaded CSV Status Bar */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-semibold text-slate-700">Fontes verificadas:</span>
              {storeScanSummary.map((st) => (
                <span
                  key={st.shopDomain}
                  className={`px-2 py-0.5 rounded border font-medium ${
                    st.status === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {st.storeLabel}:{' '}
                  {st.status === 'ok' ? `${st.ordersFound} pedidos lidos` : 'loja encerrada/sem acesso'}
                </span>
              ))}
              {uploadedCsvNames.map((fn) => (
                <span
                  key={fn}
                  className="px-2 py-0.5 rounded border bg-blue-50 border-blue-200 text-blue-900 font-mono"
                >
                  CSV: {fn}
                </span>
              ))}
              {storeScanSummary.length === 0 && uploadedCsvNames.length === 0 && !scanning && (
                <span className="text-slate-500">
                  Banco interno verificado (suba o CSV da Shopify acima para cruzar mais pedidos)
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={scanning}
              onClick={() => runScan()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-950 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${scanning ? 'animate-spin' : ''}`} />
              Reescanear
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={clearTaladroDefault}
              onChange={(e) => setClearTaladroDefault(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>
              Remover &quot;Set Taladro&quot; do Produto Padrão automático das lojas (para nunca mais
              sair por engano nos próximos lotes)
            </span>
          </label>

          {/* SECTION 1: Matched Orders Ready to Restore Automatically */}
          <div className="rounded-lg border border-emerald-200 overflow-hidden">
            <div className="bg-emerald-50 px-3.5 py-2.5 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-emerald-950">
                  1. Pedidos Identificados Automaticamente pelo E-mail / Cache ({matchedOrders.length})
                </span>
                <p className="text-[11px] text-emerald-800">
                  Cruzados com suas lojas Shopify conectadas e/ou CSVs enviados.
                </p>
              </div>

              {matchedOrders.length > 0 && (
                <button
                  type="button"
                  disabled={applyingMatched || scanning}
                  onClick={() => handleRestoreMatched(pendingMatchedOrders.length === 0)}
                  className="h-8 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {applyingMatched
                    ? 'Restaurando...'
                    : pendingMatchedOrders.length > 0
                      ? `Restaurar ${pendingMatchedOrders.length} Produto(s) Reais Agora`
                      : `Reaplicar Todos (${matchedOrders.length})`}
                </button>
              )}
            </div>

            {matchedOrders.length === 0 ? (
              <div className="p-4 text-center text-slate-500">
                {scanning
                  ? 'Buscando pedidos nas lojas Shopify conectadas e no banco...'
                  : 'Suba o CSV exportado da Shopify (ex.: Mochildade) no botão acima para cruzar automaticamente pelo e-mail.'}
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                {matchedOrders.map((m) => (
                  <div
                    key={m.shipmentId}
                    className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-900">
                          #{m.orderRef}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          ({m.trackingCode})
                        </span>
                        <span className="text-slate-700 truncate">{m.customerName}</span>
                        {m.customerEmail && (
                          <span className="text-[11px] text-slate-400 truncate">
                            {m.customerEmail}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-rose-600 line-through truncate max-w-[240px]">
                          {m.currentProduct}
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold text-emerald-800">
                          {m.detectedQuantity}x {m.detectedProductName}
                          {m.detectedVariant ? ` (${m.detectedVariant})` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {m.sourceLabel}
                      </span>
                      {!m.needsUpdate && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          ✓ Já atualizado
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 2: Unmatched Orders Grouped by Real Purchase Date (for Fallen Stores without Cache) */}
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-600" />
                    2. Pedidos de Lojas Antigas Sem Cache — Agrupados por Data da Compra (
                    {unmatchedDateGroups.reduce((a, b) => a + b.totalOrders, 0)} pedidos em{' '}
                    {unmatchedDateGroups.length} dias)
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Para lojas que caíram e não têm CSV: marque os dias da campanha (confira no seu
                    Meta Ads ou Gmail), escolha o produto real daqueles dias e aplique em 1 clique.
                  </p>
                </div>

                {unmatchedDateGroups.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setCheckedDateKeys(unmatchedDateGroups.map((g) => g.dateKey))
                      }
                      className="underline text-slate-700 hover:text-slate-950 cursor-pointer"
                    >
                      Marcar todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckedDateKeys([])}
                      className="underline text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Desmarcar
                    </button>
                  </div>
                )}
              </div>

              {unmatchedDateGroups.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                  <div className="sm:col-span-5">
                    <select
                      value={dateProductId}
                      onChange={(e) => setDateProductId(e.target.value)}
                      className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                    >
                      <option value="NEW">+ Digitar nome do produto (Espanhol)...</option>
                      {catalogProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nameEs}
                        </option>
                      ))}
                    </select>
                  </div>

                  {dateProductId === 'NEW' ? (
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={dateCustomName}
                        onChange={(e) => setDateCustomName(e.target.value)}
                        placeholder="Ex: Reno Luminoso LED Decorativo 45 cm"
                        className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                  ) : (
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={dateVariantLabel}
                        onChange={(e) => setDateVariantLabel(e.target.value)}
                        placeholder="Variante opcional (ex: Dorado / Azul)"
                        className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={applyingDates || selectedUnmatchedShipmentIds.length === 0}
                      onClick={handleApplyToCheckedDates}
                      className="w-full h-8 rounded-md bg-slate-900 hover:bg-slate-800 text-white px-3 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      {applyingDates
                        ? 'Aplicando...'
                        : `Aplicar (${selectedUnmatchedShipmentIds.length} pedidos)`}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {unmatchedDateGroups.length === 0 ? (
              <div className="p-4 text-center text-emerald-700 font-medium">
                {scanning
                  ? 'Calculando datas...'
                  : '100% dos pedidos foram encontrados no cache! Nenhum pedido pendente sem identificação.'}
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                {unmatchedDateGroups.map((g) => {
                  const checked = checkedDateKeys.includes(g.dateKey);
                  return (
                    <label
                      key={g.dateKey}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCheckedDateKeys((prev) =>
                              prev.includes(g.dateKey)
                                ? prev.filter((k) => k !== g.dateKey)
                                : [...prev, g.dateKey]
                            )
                          }
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {formatDateKeyPt(g.dateKey)}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-800 font-semibold text-[11px]">
                              {g.totalOrders} pedido(s)
                            </span>
                            {g.taladroCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[11px]">
                                <AlertTriangle className="w-3 h-3" />
                                {g.taladroCount} com Set Taladro
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            Hoje nas guias: <strong className="text-slate-700">{g.currentProductsSummary}</strong>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            Ex. clientes do dia: {g.sampleCustomers.join(', ')}
                          </div>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
          >
            Concluir e Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
