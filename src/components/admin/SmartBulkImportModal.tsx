'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Upload,
  X,
  CheckCircle2,
  Trash2,
  Edit3,
  Mail,
  Package,
  Copy,
  FileSpreadsheet
} from 'lucide-react';
import { CountryCode, Product, ShippingModel } from '@/lib/types';
import { COUNTRY_LIST } from '@/lib/constants/countries';
import { ParsedBulkOrder, parseMessyOrdersText } from '@/lib/import/smartOrderParser';
import { useAdminStore } from '@/components/admin/AdminStoreContext';
import { useToast } from '@/components/ui/ToastProvider';

export function SmartBulkImportModal({
  open,
  onClose,
  shippingModels,
  onImported,
  onOpenAppmaxExport
}: {
  open: boolean;
  onClose: () => void;
  shippingModels: ShippingModel[];
  onImported: () => void;
  onOpenAppmaxExport: () => void;
}) {
  const { toast } = useToast();
  const { realStores, selectedStore } = useAdminStore();

  const [rawText, setRawText] = useState('');
  const [defaultCountry, setDefaultCountry] = useState<CountryCode>('AR');
  const [orders, setOrders] = useState<ParsedBulkOrder[]>([]);
  const [excludedIds, setExcludedIds] = useState<Record<string, boolean>>({});
  const [editingTempId, setEditingTempId] = useState<string | null>(null);

  // Batch configuration
  const [targetStoreId, setTargetStoreId] = useState<string>('MANUAL');
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState<string>('');
  const [customProductNameEs, setCustomProductNameEs] = useState('');
  const [customProductImageUrl, setCustomProductImageUrl] = useState('');
  const [variantLabel, setVariantLabel] = useState('');
  const [shippingModelId, setShippingModelId] = useState<string>('');
  const [partnerHandoff, setPartnerHandoff] = useState(false);
  const [absentRetry, setAbsentRetry] = useState(false);
  const [sendEmails, setSendEmails] = useState(true);
  const [pushToAppmax, setPushToAppmax] = useState(false);

  const [importing, setImporting] = useState(false);
  const [resultRows, setResultRows] = useState<
    Array<{
      shipmentId: string;
      trackingCode: string;
      orderNumber: string;
      customerName: string;
      emailSent: boolean;
    }>
  >([]);

  // Sync defaults when modal opens
  useEffect(() => {
    if (!open) return;
    setResultRows([]);
    if (selectedStore && !selectedStore.accessToken.startsWith('shpat_demo')) {
      setTargetStoreId(selectedStore.id);
      setDefaultCountry(selectedStore.defaultCountry);
      if (selectedStore.defaultProductId) setProductId(selectedStore.defaultProductId);
      if (selectedStore.defaultShippingModelId) {
        setShippingModelId(selectedStore.defaultShippingModelId);
      }
      setPartnerHandoff(Boolean(selectedStore.defaultPartnerHandoff));
      setAbsentRetry(Boolean(selectedStore.defaultAbsentRetry));
    } else {
      setTargetStoreId('MANUAL');
      if (shippingModels[0] && !shippingModelId) {
        setShippingModelId(shippingModels[0].id);
      }
    }

    fetch('/api/admin/products?active=1')
      .then((r) => r.json())
      .then((data) => {
        const list: Product[] = data.products || [];
        setProducts(list);
      })
      .catch(() => {});
  }, [open, selectedStore, shippingModels, shippingModelId]);

  useEffect(() => {
    if (!shippingModelId && shippingModels[0]) {
      setShippingModelId(shippingModels[0].id);
    }
  }, [shippingModels, shippingModelId]);

  // Auto-parse whenever rawText or fallback country changes
  useEffect(() => {
    if (!rawText.trim()) {
      setOrders([]);
      setExcludedIds({});
      return;
    }
    const parsed = parseMessyOrdersText(rawText, defaultCountry);
    setOrders(parsed);
    setExcludedIds({});
  }, [rawText, defaultCountry]);

  const activeOrders = useMemo(
    () => orders.filter((o) => !excludedIds[o.tempId]),
    [orders, excludedIds]
  );

  const chosenProduct = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    toast(`Arquivo "${file.name}" carregado! Pedidos separados automaticamente.`, 'success');
    e.target.value = '';
  };

  const updateOrderField = (tempId: string, patch: Partial<ParsedBulkOrder>) => {
    setOrders((prev) => prev.map((o) => (o.tempId === tempId ? { ...o, ...patch } : o)));
  };

  const handleImport = async () => {
    if (activeOrders.length === 0) {
      toast('Cole algum texto com pedidos válidos primeiro.', 'error');
      return;
    }
    if (productId === 'NEW' && !customProductNameEs.trim()) {
      toast('Informe o nome do produto ou escolha um produto do catálogo.', 'error');
      return;
    }

    setImporting(true);
    try {
      const res = await fetch('/api/admin/shipments/bulk-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orders: activeOrders,
          shopifyStoreId: targetStoreId,
          productId: productId === 'NEW' ? 'NONE' : productId || 'NONE',
          customProductNameEs: productId === 'NEW' ? customProductNameEs : undefined,
          customProductImageUrl: productId === 'NEW' ? customProductImageUrl : undefined,
          variantLabel,
          shippingModelId,
          partnerHandoffEnabled: partnerHandoff,
          absentRetryEnabled: absentRetry,
          autoProgression: true,
          sendEmails,
          pushToAppmax
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao importar pedidos.', 'error');
        return;
      }

      setResultRows(data.created || []);
      const dupMsg =
        data.skippedDuplicates > 0
          ? ` (${data.skippedDuplicates} já existiam e foram pulados)`
          : '';
      toast(
        `${data.importedCount} pedido(s) importado(s) com códigos gerados!${dupMsg}`,
        'success'
      );
      onImported();
    } catch {
      toast('Falha de rede ao importar pedidos.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const copyAllResults = () => {
    const text = resultRows
      .map((r) => `${r.orderNumber.replace(/^#/, '')} | ${r.customerName} | ${r.trackingCode}`)
      .join('\n');
    navigator.clipboard.writeText(text);
    toast('Lista de pedidos e rastreios copiada!', 'success');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/55">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-slate-900">
                Importação Inteligente em Massa (Texto / Arquivo Aleatório)
              </h2>
              <p className="text-xs text-slate-500">
                Cole mensagens do WhatsApp, cópias da Appmax ou suba um arquivo — o sistema separa cada cliente e gera os rastreios na hora.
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

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {resultRows.length > 0 ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-emerald-950">
                      {resultRows.length} pedido(s) importado(s) e prontos para rastreio!
                    </p>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      Todos os IDs Appmax, e-mails, telefones, documentos e endereços já foram gravados no painel.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={copyAllResults}
                    className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Códigos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAppmaxExport();
                    }}
                    className="h-8 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Exportar CSV Appmax Agora
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Pedido</th>
                      <th className="py-2 px-3">Cliente</th>
                      <th className="py-2 px-3">Código de Rastreio Gerado</th>
                      <th className="py-2 px-3">E-mail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resultRows.map((r) => (
                      <tr key={r.shipmentId}>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-700">
                          {r.orderNumber}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900">{r.customerName}</td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-900">
                          {r.trackingCode}
                        </td>
                        <td className="py-2 px-3 text-slate-600">
                          {r.emailSent ? 'Enviado' : 'Salvo (pronto p/ envio)'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <>
              {/* Step 1: Messy Input */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">
                    1. Cole o texto completo ou carregue um arquivo (.txt / .csv):
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Carregar arquivo (.txt / .csv)
                      <input
                        type="file"
                        accept=".txt,.csv,.log,text/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                    {rawText && (
                      <button
                        type="button"
                        onClick={() => setRawText('')}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  rows={6}
                  placeholder={`Cole aqui qualquer bloco bagunçado com vários pedidos (ex: mensagens copiadas do WhatsApp com "Pedido #137514411", "Cliente", "Entrega", menu Appmax misturado, etc.) — o sistema limpa o lixo e separa cada pedido sozinho.`}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/40 p-3 text-xs font-mono text-slate-800 focus:outline-none focus:border-slate-900 focus:bg-white"
                />
              </div>

              {/* Step 2: Batch Settings */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <p className="text-xs font-bold text-slate-800">
                  2. Configurações padrão para todos os pedidos detectados:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Vincular à Loja (no Painel)
                    </label>
                    <select
                      value={targetStoreId}
                      onChange={(e) => {
                        setTargetStoreId(e.target.value);
                        const st = realStores.find((x) => x.id === e.target.value);
                        if (st) {
                          setDefaultCountry(st.defaultCountry);
                          if (st.defaultProductId) setProductId(st.defaultProductId);
                          if (st.defaultShippingModelId) setShippingModelId(st.defaultShippingModelId);
                          setPartnerHandoff(st.defaultPartnerHandoff);
                          setAbsentRetry(st.defaultAbsentRetry);
                        }
                      }}
                      className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      <option value="MANUAL">Envio Manual / Geral</option>
                      {realStores.map((st) => (
                        <option key={st.id} value={st.id}>
                          Loja: {st.storeLabel} ({st.defaultCountry})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      País padrão (se não citado no texto)
                    </label>
                    <select
                      value={defaultCountry}
                      onChange={(e) => setDefaultCountry(e.target.value as CountryCode)}
                      className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      {COUNTRY_LIST.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.flag} {c.namePt} ({c.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Modelo de Frete
                    </label>
                    <select
                      value={shippingModelId}
                      onChange={(e) => setShippingModelId(e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      {shippingModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.namePt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Produto exibido no rastreio
                    </label>
                    <div className="flex items-center gap-1.5">
                      {chosenProduct?.imageUrl ? (
                        <img
                          src={chosenProduct.imageUrl}
                          alt=""
                          className="w-8 h-8 rounded border border-slate-200 object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
                          <Package className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <select
                        value={productId}
                        onChange={(e) => {
                          setProductId(e.target.value);
                          const p = products.find((x) => x.id === e.target.value);
                          if (p) setVariantLabel(p.variants[0] || '');
                        }}
                        className="flex-1 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs min-w-0"
                      >
                        <option value="">Genérico / Padrão da Loja</option>
                        <option value="NEW">+ Criar produto agora</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {!p.shopifyStoreId || !p.shopifyProductId
                              ? `[Global] ${p.nameEs}`
                              : p.nameEs}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {productId === 'NEW' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <input
                      value={customProductNameEs}
                      onChange={(e) => setCustomProductNameEs(e.target.value)}
                      placeholder="Nome do produto em espanhol *"
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <input
                      value={customProductImageUrl}
                      onChange={(e) => setCustomProductImageUrl(e.target.value)}
                      placeholder="URL da foto (opcional)"
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <input
                      value={variantLabel}
                      onChange={(e) => setVariantLabel(e.target.value)}
                      placeholder="Variação (opcional)"
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={partnerHandoff}
                      onChange={(e) => setPartnerHandoff(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Parceira +24h</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={absentRetry}
                      onChange={(e) => setAbsentRetry(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>3 Tentativas +5d</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-blue-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendEmails}
                      onChange={(e) => setSendEmails(e.target.checked)}
                      className="rounded border-blue-400"
                    />
                    <Mail className="w-3.5 h-3.5 text-blue-700" />
                    <span>Enviar e-mail automático com o código + link agora</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pushToAppmax}
                      onChange={(e) => setPushToAppmax(e.target.checked)}
                      className="rounded border-emerald-500"
                    />
                    <span>Enviar rastreios direto p/ API Appmax (se conectada)</span>
                  </label>
                </div>
              </div>

              {/* Step 3: Live Separated Orders Preview */}
              {orders.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      3. Pedidos separados automaticamente ({activeOrders.length} de {orders.length} selecionados):
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Clique no lápis se quiser ajustar algum endereço ou nome antes de importar
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {orders.map((ord) => {
                      const isExcluded = Boolean(excludedIds[ord.tempId]);
                      const isEditing = editingTempId === ord.tempId;

                      return (
                        <div
                          key={ord.tempId}
                          className={`p-3 text-xs transition-colors ${
                            isExcluded ? 'bg-slate-50 opacity-50' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={!isExcluded}
                                onChange={(e) =>
                                  setExcludedIds((prev) => ({
                                    ...prev,
                                    [ord.tempId]: !e.target.checked
                                  }))
                                }
                                className="mt-0.5 rounded border-slate-300"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                                    {ord.orderNumber}
                                  </span>
                                  <span className="font-bold text-slate-900">
                                    {ord.customerName}
                                  </span>
                                  <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800">
                                    {ord.countryCode}
                                  </span>
                                  {ord.amountText && (
                                    <span className="text-[11px] font-mono text-emerald-700">
                                      {ord.amountText}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 truncate">
                                  {ord.customerEmail}
                                  {ord.customerPhone ? ` • ${ord.customerPhone}` : ''}
                                  {ord.customerDocument ? ` • Doc: ${ord.customerDocument}` : ''}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {ord.addressLine1} — {ord.city}/{ord.state}
                                  {ord.postalCode ? ` • CP: ${ord.postalCode}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingTempId(isEditing ? null : ord.tempId)
                                }
                                title="Editar este pedido"
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setOrders((prev) => prev.filter((x) => x.tempId !== ord.tempId))
                                }
                                title="Remover da lista"
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="mt-2.5 pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                value={ord.customerName}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, { customerName: e.target.value })
                                }
                                placeholder="Nome"
                                className="h-8 rounded border border-slate-200 px-2 text-xs"
                              />
                              <input
                                value={ord.customerEmail}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, { customerEmail: e.target.value })
                                }
                                placeholder="E-mail"
                                className="h-8 rounded border border-slate-200 px-2 text-xs"
                              />
                              <input
                                value={ord.customerPhone || ''}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, { customerPhone: e.target.value })
                                }
                                placeholder="Telefone"
                                className="h-8 rounded border border-slate-200 px-2 text-xs"
                              />
                              <input
                                value={ord.addressLine1}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, { addressLine1: e.target.value })
                                }
                                placeholder="Endereço"
                                className="h-8 rounded border border-slate-200 px-2 text-xs sm:col-span-2"
                              />
                              <input
                                value={ord.postalCode || ''}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, { postalCode: e.target.value })
                                }
                                placeholder="CP / CEP"
                                className="h-8 rounded border border-slate-200 px-2 text-xs"
                              />
                              <input
                                value={ord.city}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, {
                                    city: e.target.value,
                                    neighborhood: e.target.value
                                  })
                                }
                                placeholder="Cidade"
                                className="h-8 rounded border border-slate-200 px-2 text-xs"
                              />
                              <input
                                value={ord.state}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, { state: e.target.value })
                                }
                                placeholder="Estado / Província"
                                className="h-8 rounded border border-slate-200 px-2 text-xs"
                              />
                              <select
                                value={ord.countryCode}
                                onChange={(e) =>
                                  updateOrderField(ord.tempId, {
                                    countryCode: e.target.value as CountryCode
                                  })
                                }
                                className="h-8 rounded border border-slate-200 px-2 text-xs bg-white"
                              >
                                {COUNTRY_LIST.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {c.namePt} ({c.code})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            {resultRows.length > 0
              ? `Pronto! ${resultRows.length} guia(s) salvas.`
              : orders.length > 0
                ? `${activeOrders.length} pedido(s) prontos para criar rastreio automático`
                : 'Aguardando colar texto ou enviar arquivo'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 px-4 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Fechar
            </button>
            {resultRows.length === 0 ? (
              <button
                type="button"
                disabled={importing || activeOrders.length === 0}
                onClick={handleImport}
                className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {importing
                  ? 'Gerando rastreios...'
                  : `Importar & Gerar ${activeOrders.length} Rastreio(s)`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setResultRows([]);
                  setRawText('');
                }}
                className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 text-xs font-bold cursor-pointer"
              >
                Importar Novo Lote
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
