'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Save, Package, ChevronDown, ChevronUp } from 'lucide-react';
import { Product, ShippingModel, ShopifyStore } from '@/lib/types';
import { useToast } from '@/components/ui/ToastProvider';

type TriState = 'KEEP' | 'ON' | 'OFF';
type Scope = 'PENDING_IN_STORE' | 'ALL_IN_STORE' | 'SELECTED' | 'STORE_ONLY';

export function StoreBulkPresetPanel({
  store,
  shippingModels,
  selectedIds,
  onApplied
}: {
  store: ShopifyStore;
  shippingModels: ShippingModel[];
  selectedIds: string[];
  onApplied: () => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [busy, setBusy] = useState(false);

  const [productId, setProductId] = useState<string>('KEEP');
  const [customName, setCustomName] = useState('');
  const [customImage, setCustomImage] = useState('');
  const [variantLabel, setVariantLabel] = useState('');
  const [shippingModelId, setShippingModelId] = useState('KEEP');
  const [partner, setPartner] = useState<TriState>('KEEP');
  const [absent, setAbsent] = useState<TriState>('KEEP');
  const [scope, setScope] = useState<Scope>('PENDING_IN_STORE');
  const [saveAsDefault, setSaveAsDefault] = useState(true);

  // Hydrate from current store presets
  useEffect(() => {
    setProductId(store.defaultProductId || 'KEEP');
    setVariantLabel(store.defaultVariantLabel || '');
    setShippingModelId(store.defaultShippingModelId || 'KEEP');
    setPartner(store.defaultPartnerHandoff ? 'ON' : 'KEEP');
    setAbsent(store.defaultAbsentRetry ? 'ON' : 'KEEP');
    setCustomName('');
    setCustomImage('');
  }, [store]);

  const loadAllProducts = React.useCallback(async () => {
    const res = await fetch('/api/admin/products?active=1');
    const data = await res.json();
    const list: Product[] = (data.products || []).slice().sort((a: Product, b: Product) => {
      const rank = (p: Product) =>
        !p.shopifyStoreId || !p.shopifyProductId ? 0 : p.shopifyStoreId === store.id ? 1 : 2;
      return rank(a) - rank(b);
    });
    setProducts(list);
  }, [store.id]);

  useEffect(() => {
    loadAllProducts();
  }, [loadAllProducts, open]);

  useEffect(() => {
    if (selectedIds.length > 0) setScope('SELECTED');
  }, [selectedIds.length]);

  const chosen = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  );

  const hasPreset =
    Boolean(store.defaultProductId) || store.defaultPartnerHandoff || store.defaultAbsentRetry;

  const handleApply = async () => {
    if (scope === 'SELECTED' && selectedIds.length === 0) {
      toast('Selecione pedidos na tabela ou escolha outro alcance.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        shopifyStoreId: store.id,
        targetScope: scope,
        shipmentIds: selectedIds,
        saveAsStoreDefault: saveAsDefault || scope === 'STORE_ONLY',
        productId: productId === 'NEW' ? 'KEEP' : productId,
        shippingModelId
      };
      if (productId === 'NEW') {
        if (!customName.trim()) {
          toast('Informe o nome do novo produto.', 'error');
          setBusy(false);
          return;
        }
        payload.customProductNameEs = customName.trim();
        payload.customProductImageUrl = customImage.trim();
      }
      if (variantLabel.trim() || productId !== 'KEEP') payload.variantLabel = variantLabel.trim();
      if (partner !== 'KEEP') payload.partnerHandoffEnabled = partner === 'ON';
      if (absent !== 'KEEP') payload.absentRetryEnabled = absent === 'ON';

      const res = await fetch('/api/admin/shipments/bulk-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao aplicar edição em massa.', 'error');
        return;
      }
      toast(
        scope === 'STORE_ONLY'
          ? `Predefinição de ${store.storeLabel} salva! Novos pedidos já entram com ela.`
          : `${data.updatedCount} pedido(s) atualizado(s)${saveAsDefault ? ' e predefinição da loja salva' : ''}!`,
        'success'
      );
      await loadAllProducts();
      if (data.store?.defaultProductId) {
        setProductId(data.store.defaultProductId);
        setCustomName('');
        setCustomImage('');
      }
      onApplied();
    } finally {
      setBusy(false);
    }
  };

  const defaultProdName = useMemo(
    () => products.find((p) => p.id === store.defaultProductId)?.nameEs || null,
    [products, store.defaultProductId]
  );

  const triBtn = (val: TriState, cur: TriState, set: (v: TriState) => void, label: string) => (
    <button
      type="button"
      onClick={() => set(val)}
      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
        cur === val
          ? 'bg-slate-900 text-white border-slate-900'
          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50"
      >
        <div className="flex items-center gap-2 text-left">
          <Layers className="w-4 h-4 text-slate-700" />
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Predefinições & Edição em Massa — {store.storeLabel}
            </p>
            <p className="text-[11px] text-slate-500">
              {hasPreset
                ? `Ativo: ${defaultProdName || (store.defaultProductId ? 'produto padrão' : 'produto original')}${store.defaultPartnerHandoff ? ' • Parceira +24h' : ''}${store.defaultAbsentRetry ? ' • 3 Tentativas' : ''} — aplicado automaticamente em novos pedidos.`
                : 'Defina produto, transporte parceiro e tentativas para todos os pedidos desta loja.'}
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-200 p-4 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Product */}
            <div className="lg:col-span-5 space-y-2">
              <label className="block text-[11px] font-semibold text-slate-700">
                Produto exibido ao cliente (qualquer produto do catálogo)
              </label>
              <div className="flex items-center gap-2">
                {chosen?.imageUrl ? (
                  <img
                    src={chosen.imageUrl}
                    alt=""
                    className="w-9 h-9 rounded border border-slate-200 object-cover shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="w-4 h-4" />
                  </div>
                )}
                <select
                  value={productId}
                  onChange={(e) => {
                    setProductId(e.target.value);
                    const p = products.find((x) => x.id === e.target.value);
                    if (p) setVariantLabel(p.variants[0] || '');
                  }}
                  className="flex-1 h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="KEEP">Manter produto original de cada pedido</option>
                  <option value="NEW">+ Criar novo produto global agora</option>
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
              {productId === 'NEW' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Nome em espanhol"
                    className="h-8 rounded-md border border-slate-200 px-2.5 text-xs"
                  />
                  <input
                    value={customImage}
                    onChange={(e) => setCustomImage(e.target.value)}
                    placeholder="URL da foto (opcional)"
                    className="h-8 rounded-md border border-slate-200 px-2.5 text-xs"
                  />
                </div>
              )}
              {productId !== 'KEEP' && (
                <input
                  value={variantLabel}
                  onChange={(e) => setVariantLabel(e.target.value)}
                  list="bulk-variant-options"
                  placeholder="Variação (opcional)"
                  className="w-full h-8 rounded-md border border-slate-200 px-2.5 text-xs"
                />
              )}
              <datalist id="bulk-variant-options">
                {(chosen?.variants || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            {/* Shipping + contingencies */}
            <div className="lg:col-span-4 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Serviço / Prazo
                </label>
                <select
                  value={shippingModelId}
                  onChange={(e) => setShippingModelId(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="KEEP">Manter atual</option>
                  {shippingModels.map((sm) => (
                    <option key={sm.id} value={sm.id}>
                      {sm.namePt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-700 w-28">Parceira +24h:</span>
                {triBtn('KEEP', partner, setPartner, 'Manter')}
                {triBtn('ON', partner, setPartner, 'ON')}
                {triBtn('OFF', partner, setPartner, 'OFF')}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-700 w-28">3 Tentativas +5d:</span>
                {triBtn('KEEP', absent, setAbsent, 'Manter')}
                {triBtn('ON', absent, setAbsent, 'ON')}
                {triBtn('OFF', absent, setAbsent, 'OFF')}
              </div>
            </div>

            {/* Scope */}
            <div className="lg:col-span-3 space-y-2">
              <label className="block text-[11px] font-semibold text-slate-700">Aplicar em</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as Scope)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="PENDING_IN_STORE">Pedidos pendentes desta loja</option>
                <option value="ALL_IN_STORE">Todos os pedidos desta loja</option>
                <option value="SELECTED">
                  Selecionados na tabela ({selectedIds.length})
                </option>
                <option value="STORE_ONLY">Só salvar predefinição (novos pedidos)</option>
              </select>
              <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAsDefault || scope === 'STORE_ONLY'}
                  disabled={scope === 'STORE_ONLY'}
                  onChange={(e) => setSaveAsDefault(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  Salvar como predefinição da loja (próximos pedidos importados já chegam assim)
                </span>
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleApply}
              disabled={busy}
              className="h-9 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Aplicando...' : 'Aplicar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
