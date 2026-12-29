'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Layers, Save, Package, ChevronDown, ChevronUp } from 'lucide-react';
import { AppmaxAccount, Product, ShippingModel, ShopifyStore } from '@/lib/types';
import { COUNTRY_LIST } from '@/lib/constants/countries';
import { ALL_STATUSES } from '@/lib/constants/statuses';
import { useToast } from '@/components/ui/ToastProvider';

type TriState = 'KEEP' | 'ON' | 'OFF';
type UIBulkScope =
  | 'SELECTED'
  | 'VISIBLE_LIST'
  | 'PENDING_IN_STORE'
  | 'ALL_IN_SCOPE'
  | 'DEFAULT_ONLY';

export function BulkOrderEditorPanel({
  mode,
  scopeId,
  scopeLabel,
  shopifyStore,
  appmaxAccount,
  shippingModels,
  selectedIds,
  visibleIds,
  forceOpenSignal,
  onApplied
}: {
  mode: 'SHOPIFY_OR_GLOBAL' | 'APPMAX';
  scopeId: string;
  scopeLabel: string;
  shopifyStore?: ShopifyStore | null;
  appmaxAccount?: AppmaxAccount | null;
  shippingModels: ShippingModel[];
  selectedIds: string[];
  visibleIds: string[];
  forceOpenSignal?: number;
  onApplied: () => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [busy, setBusy] = useState(false);

  // Bulk Editable Fields
  const [productId, setProductId] = useState<string>('KEEP');
  const [customName, setCustomName] = useState('');
  const [customImage, setCustomImage] = useState('');
  const [variantLabel, setVariantLabel] = useState('');
  const [quantity, setQuantity] = useState('');
  const [shippingModelId, setShippingModelId] = useState('KEEP');
  const [currentStatus, setCurrentStatus] = useState('KEEP');
  const [countryCode, setCountryCode] = useState('KEEP');
  const [partner, setPartner] = useState<TriState>('KEEP');
  const [absent, setAbsent] = useState<TriState>('KEEP');
  const [autoProg, setAutoProg] = useState<TriState>('KEEP');
  const [scope, setScope] = useState<UIBulkScope>(
    selectedIds.length > 0 ? 'SELECTED' : 'VISIBLE_LIST'
  );
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  // Open automatically when user clicks "Editar em Massa" in the selection bar
  useEffect(() => {
    if (forceOpenSignal && forceOpenSignal > 0) {
      setOpen(true);
      if (selectedIds.length > 0) {
        setScope('SELECTED');
      }
    }
  }, [forceOpenSignal, selectedIds.length]);

  useEffect(() => {
    if (selectedIds.length > 0) {
      setScope('SELECTED');
    } else if (scope === 'SELECTED') {
      setScope('VISIBLE_LIST');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds.length]);

  // Hydrate defaults when switching store/account
  useEffect(() => {
    const activePresetSource = mode === 'APPMAX' ? appmaxAccount : shopifyStore;
    if (activePresetSource) {
      setProductId(activePresetSource.defaultProductId || 'KEEP');
      setVariantLabel(activePresetSource.defaultVariantLabel || '');
      setShippingModelId(activePresetSource.defaultShippingModelId || 'KEEP');
      setPartner(activePresetSource.defaultPartnerHandoff ? 'ON' : 'KEEP');
      setAbsent(activePresetSource.defaultAbsentRetry ? 'ON' : 'KEEP');
      setSaveAsDefault(true);
    } else {
      setProductId('KEEP');
      setVariantLabel('');
      setShippingModelId('KEEP');
      setPartner('KEEP');
      setAbsent('KEEP');
      setSaveAsDefault(false);
    }
    setQuantity('');
    setCurrentStatus('KEEP');
    setCountryCode('KEEP');
    setAutoProg('KEEP');
    setCustomName('');
    setCustomImage('');
  }, [mode, shopifyStore, appmaxAccount]);

  const loadProducts = useCallback(async () => {
    const res = await fetch('/api/admin/products?active=1');
    const data = await res.json();
    if (res.ok) {
      setProducts(data.products || []);
    }
  }, []);

  useEffect(() => {
    if (open || shopifyStore?.defaultProductId || appmaxAccount?.defaultProductId) {
      loadProducts();
    }
  }, [open, shopifyStore?.defaultProductId, appmaxAccount?.defaultProductId, loadProducts]);

  const chosenProduct = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  );

  const canSaveDefault =
    mode === 'APPMAX' ? true : Boolean(shopifyStore && scopeId !== 'ALL' && scopeId !== 'MANUAL');

  const handleApply = async () => {
    if (scope === 'SELECTED' && selectedIds.length === 0) {
      toast('Marque ao menos 1 pedido na tabela abaixo ou mude o campo "Aplicar em".', 'error');
      return;
    }
    if (scope === 'VISIBLE_LIST' && visibleIds.length === 0) {
      toast('Nenhum pedido visível na lista atual para atualizar.', 'error');
      return;
    }
    if (productId === 'NEW' && !customName.trim()) {
      toast('Informe o nome em espanhol do novo produto.', 'error');
      return;
    }

    setBusy(true);
    try {
      let apiScope = 'SELECTED';
      let targetShipmentIds: string[] = [];

      if (scope === 'SELECTED') {
        apiScope = 'SELECTED';
        targetShipmentIds = selectedIds;
      } else if (scope === 'VISIBLE_LIST') {
        apiScope = 'SELECTED';
        targetShipmentIds = visibleIds;
      } else if (scope === 'PENDING_IN_STORE') {
        apiScope = 'PENDING_IN_STORE';
      } else if (scope === 'ALL_IN_SCOPE') {
        apiScope = mode === 'APPMAX' ? 'ALL_APPMAX' : 'ALL_IN_STORE';
      } else if (scope === 'DEFAULT_ONLY') {
        apiScope = mode === 'APPMAX' ? 'APPMAX_ACCOUNT_ONLY' : 'STORE_ONLY';
      }

      const payload: Record<string, unknown> = {
        targetScope: apiScope,
        shipmentIds: targetShipmentIds,
        shopifyStoreId: mode === 'SHOPIFY_OR_GLOBAL' ? scopeId : undefined,
        appmaxAccountId: mode === 'APPMAX' ? scopeId : undefined,
        saveAsStoreDefault:
          mode === 'SHOPIFY_OR_GLOBAL' && canSaveDefault && (saveAsDefault || scope === 'DEFAULT_ONLY'),
        saveAsAppmaxDefault:
          mode === 'APPMAX' && (saveAsDefault || scope === 'DEFAULT_ONLY'),
        productId: productId === 'NEW' ? 'KEEP' : productId,
        shippingModelId,
        currentStatus,
        countryCode
      };

      if (productId === 'NEW') {
        payload.customProductNameEs = customName.trim();
        payload.customProductImageUrl = customImage.trim();
      }
      if (variantLabel.trim() || productId !== 'KEEP') {
        payload.variantLabel = variantLabel.trim();
      }
      if (quantity.trim()) {
        payload.quantity = Number(quantity);
      }
      if (partner !== 'KEEP') payload.partnerHandoffEnabled = partner === 'ON';
      if (absent !== 'KEEP') payload.absentRetryEnabled = absent === 'ON';
      if (autoProg !== 'KEEP') payload.autoProgression = autoProg === 'ON';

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
        scope === 'DEFAULT_ONLY'
          ? `Predefinição padrão salva para ${scopeLabel}!`
          : `${data.updatedCount} pedido(s) atualizado(s) em massa!`,
        'success'
      );

      await loadProducts();
      setCustomName('');
      setCustomImage('');
      onApplied();
    } finally {
      setBusy(false);
    }
  };

  const triPill = (val: TriState, cur: TriState, set: (v: TriState) => void, label: string) => (
    <button
      type="button"
      onClick={() => set(val)}
      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
        cur === val
          ? 'bg-slate-900 text-white border-slate-900'
          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/80 transition-colors"
      >
        <div className="flex items-center gap-2.5 text-left min-w-0">
          <div className="w-7 h-7 rounded-md bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Layers className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Edição em Massa — Produto, Frete, Status &amp; Regras
              </span>
              {selectedIds.length > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                  {selectedIds.length} selecionado(s)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              Altere produto, variante, prazo de frete, etapa de rastreio, país ou contingências de vários pedidos de uma só vez ({scopeLabel}).
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 shrink-0">
          {open ? (
            <>
              Fechar <ChevronUp className="w-4 h-4 text-slate-400" />
            </>
          ) : (
            <>
              Editar em Massa <ChevronDown className="w-4 h-4 text-slate-400" />
            </>
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-200 p-4 bg-slate-50/40 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Col 1: Product, Variant & Quantity */}
            <div className="lg:col-span-4 space-y-2.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                1. Produto, Variante &amp; Quantidade
              </label>

              <div className="flex items-center gap-2">
                {chosenProduct?.imageUrl ? (
                  <img
                    src={chosenProduct.imageUrl}
                    alt=""
                    className="w-8 h-8 rounded border border-slate-200 object-cover bg-white shrink-0"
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
                  className="flex-1 h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="KEEP">Produto: Manter atual</option>
                  <option value="NEW">+ Criar novo produto agora</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameEs}
                    </option>
                  ))}
                </select>
              </div>

              {productId === 'NEW' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Nome em Espanhol *"
                    className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                  <input
                    value={customImage}
                    onChange={(e) => setCustomImage(e.target.value)}
                    placeholder="URL da foto (opcional)"
                    className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <input
                  value={variantLabel}
                  onChange={(e) => setVariantLabel(e.target.value)}
                  list="unified-bulk-variants"
                  placeholder="Variante (manter se vazio)"
                  className="col-span-2 h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="Qtd (manter)"
                  className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
                />
              </div>

              <datalist id="unified-bulk-variants">
                {(chosenProduct?.variants || []).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            {/* Col 2: Freight Model, Tracking Status & Country */}
            <div className="lg:col-span-4 space-y-2.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                2. Frete, Etapa do Rastreio &amp; País
              </label>

              <select
                value={shippingModelId}
                onChange={(e) => setShippingModelId(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="KEEP">Frete / Prazo: Manter atual</option>
                {shippingModels.map((sm) => (
                  <option key={sm.id} value={sm.id}>
                    Frete: {sm.namePt}
                  </option>
                ))}
              </select>

              <select
                value={currentStatus}
                onChange={(e) => setCurrentStatus(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="KEEP">Status / Etapa: Manter atual</option>
                {ALL_STATUSES.map((st) => (
                  <option key={st.code} value={st.code}>
                    Mudar etapa p/: {st.shortPt}
                  </option>
                ))}
              </select>

              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="KEEP">País de Destino: Manter atual</option>
                {COUNTRY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} Mudar país p/: {c.namePt} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Col 3: Rules & Scope */}
            <div className="lg:col-span-4 space-y-2.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                3. Regras de Prazo &amp; Onde Aplicar
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600">Parceira (+24h):</span>
                  <div className="flex items-center gap-1">
                    {triPill('KEEP', partner, setPartner, 'Manter')}
                    {triPill('ON', partner, setPartner, 'ON')}
                    {triPill('OFF', partner, setPartner, 'OFF')}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600">3 Tentativas (+5d):</span>
                  <div className="flex items-center gap-1">
                    {triPill('KEEP', absent, setAbsent, 'Manter')}
                    {triPill('ON', absent, setAbsent, 'ON')}
                    {triPill('OFF', absent, setAbsent, 'OFF')}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600">Auto-progressão:</span>
                  <div className="flex items-center gap-1">
                    {triPill('KEEP', autoProg, setAutoProg, 'Manter')}
                    {triPill('ON', autoProg, setAutoProg, 'ON')}
                    {triPill('OFF', autoProg, setAutoProg, 'OFF')}
                  </div>
                </div>
              </div>

              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as UIBulkScope)}
                className="w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
              >
                <option value="SELECTED">
                  Aplicar só nos selecionados na tabela ({selectedIds.length})
                </option>
                <option value="VISIBLE_LIST">
                  Aplicar só nos pedidos filtrados na tela ({visibleIds.length}) — sem mexer nos outros
                </option>
                {mode === 'SHOPIFY_OR_GLOBAL' && (
                  <option value="PENDING_IN_STORE">
                    Aplicar nos pendentes de envio ({scopeLabel})
                  </option>
                )}
                <option value="ALL_IN_SCOPE">
                  Aplicar em todo o histórico ({scopeLabel})
                </option>
                {canSaveDefault && (
                  <option value="DEFAULT_ONLY">
                    Apenas salvar como padrão p/ novos pedidos
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            {canSaveDefault ? (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAsDefault || scope === 'DEFAULT_ONLY'}
                  disabled={scope === 'DEFAULT_ONLY'}
                  onChange={(e) => setSaveAsDefault(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>
                  Salvar também como predefinição padrão ({scopeLabel}) para os próximos pedidos
                </span>
              </label>
            ) : (
              <span className="text-[11px] text-slate-500">
                Dica: selecione uma loja específica se quiser salvar uma predefinição fixa por loja.
              </span>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleApply}
              className="h-9 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Aplicando alterações...' : 'Aplicar Edição em Massa'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
