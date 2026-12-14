'use client';

import React, { useEffect, useState } from 'react';
import { Edit3, Package, Plus, Save, Trash2, X } from 'lucide-react';
import { Product, Shipment } from '@/lib/types';
import { useToast } from '@/components/ui/ToastProvider';

interface DraftItem {
  productId: string; // '' = custom/original snapshot
  productNameEs: string;
  productImageUrl: string;
  variantLabel: string;
  quantity: number;
}

export function ShipmentItemsEditor({
  shipment,
  onSaved
}: {
  shipment: Shipment;
  onSaved: (s: Shipment) => void;
}) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);

  useEffect(() => {
    if (!editing) return;
    setDrafts(
      (shipment.items || []).map((it) => ({
        productId: it.productId || '',
        productNameEs: it.productNameEsSnapshot,
        productImageUrl: it.productImageSnapshot || '',
        variantLabel: it.variantLabel || '',
        quantity: it.quantity
      }))
    );
    (async () => {
      const data = await fetch('/api/admin/products?active=1').then((r) => r.json());
      const list: Product[] = (data.products || []).slice().sort((a: Product, b: Product) => {
        const rank = (p: Product) =>
          !p.shopifyStoreId || !p.shopifyProductId
            ? 0
            : p.shopifyStoreId === shipment.shopifyStoreId
              ? 1
              : 2;
        return rank(a) - rank(b);
      });
      setProducts(list);
    })();
  }, [editing, shipment]);

  const update = (idx: number, patch: Partial<DraftItem>) =>
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));

  const handlePickProduct = (idx: number, pid: string) => {
    const p = products.find((x) => x.id === pid);
    if (p) {
      update(idx, {
        productId: p.id,
        productNameEs: p.nameEs,
        productImageUrl: p.imageUrl || '',
        variantLabel: p.variants[0] || ''
      });
    } else {
      update(idx, { productId: '' });
    }
  };

  const handleSave = async () => {
    if (drafts.length === 0 || drafts.some((d) => !d.productNameEs.trim())) {
      toast('Cada item precisa de um nome de produto.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/shipments/${shipment.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: drafts })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao salvar produtos.', 'error');
        return;
      }
      onSaved(data.shipment);
      setEditing(false);
      toast('Produto do cliente atualizado na página de rastreio!', 'success');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm text-slate-900">Produtos do Cliente</h3>
        {!editing ? (
          <button
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Editar
          </button>
        ) : (
          <button
            onClick={() => setEditing(false)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancelar
          </button>
        )}
      </div>

      {!editing ? (
        <div className="space-y-2.5">
          {(shipment.items || []).map((it) => (
            <div key={it.id} className="flex items-center gap-3 p-2 rounded-xl bg-slate-50">
              {it.productImageSnapshot ? (
                <img
                  src={it.productImageSnapshot}
                  alt={it.productNameEsSnapshot}
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
                  <Package className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 line-clamp-2">
                  {it.quantity}x {it.productNameEsSnapshot}
                </p>
                {it.variantLabel && (
                  <p className="text-[11px] text-slate-500">{it.variantLabel}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {drafts.map((d, idx) => {
            const cat = products.find((p) => p.id === d.productId);
            return (
              <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <select
                    value={cat ? d.productId : ''}
                    onChange={(e) => handlePickProduct(idx, e.target.value)}
                    className="flex-1 h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value="">Personalizado / original</option>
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
                  {drafts.length > 1 && (
                    <button
                      onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <input
                  value={d.productNameEs}
                  onChange={(e) => update(idx, { productNameEs: e.target.value })}
                  placeholder="Nome em espanhol"
                  className="w-full h-8 rounded-md border border-slate-200 px-2 text-xs"
                />
                <input
                  value={d.productImageUrl}
                  onChange={(e) => update(idx, { productImageUrl: e.target.value })}
                  placeholder="URL da foto"
                  className="w-full h-8 rounded-md border border-slate-200 px-2 text-xs"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={d.variantLabel}
                    onChange={(e) => update(idx, { variantLabel: e.target.value })}
                    list={`variants-${idx}`}
                    placeholder="Variação"
                    className="col-span-2 h-8 rounded-md border border-slate-200 px-2 text-xs"
                  />
                  <datalist id={`variants-${idx}`}>
                    {(cat?.variants || []).map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                  <input
                    type="number"
                    min={1}
                    value={d.quantity}
                    onChange={(e) => update(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                    className="h-8 rounded-md border border-slate-200 px-2 text-xs"
                  />
                </div>
              </div>
            );
          })}

          <button
            onClick={() =>
              setDrafts((prev) => [
                ...prev,
                { productId: '', productNameEs: '', productImageUrl: '', variantLabel: '', quantity: 1 }
              ])
            }
            className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar item
          </button>

          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold py-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Salvando...' : 'Salvar Produtos'}
          </button>
        </div>
      )}
    </div>
  );
}
