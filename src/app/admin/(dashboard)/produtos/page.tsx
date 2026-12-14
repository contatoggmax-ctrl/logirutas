'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  Edit3,
  Upload,
  Package,
  CheckCircle2,
  XCircle,
  RefreshCw
} from 'lucide-react';
import { Product } from '@/lib/types';
import { useToast } from '@/components/ui/ToastProvider';
import { useAdminStore } from '@/components/admin/AdminStoreContext';

async function compressImageFileToWebpDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido'));
      img.onload = () => {
        const maxDim = 600;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas não suportado'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/webp', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function AdminProdutosPage() {
  const { toast } = useToast();
  const { stores, selectedStoreId, selectedStore, loadingStores, syncVersion } = useAdminStore();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [showAllStores, setShowAllStores] = useState(true);

  // Modal / Form State
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameEs, setNameEs] = useState('');
  const [internalNamePt, setInternalNamePt] = useState('');
  const [sku, setSku] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [variantsText, setVariantsText] = useState('');
  const [productScopeStoreId, setProductScopeStoreId] = useState<string>('GLOBAL');

  const loadProducts = useCallback(async () => {
    if (loadingStores) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (!showAllStores && selectedStoreId && selectedStoreId !== 'ALL') {
        params.set('shopifyStoreId', selectedStoreId);
      }
      const res = await fetch(`/api/admin/products?${params.toString()}`);
      const data = await res.json();
      if (res.ok) setProducts(data.products || []);
    } finally {
      setLoading(false);
    }
  }, [loadingStores, selectedStoreId, showAllStores]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts, syncVersion]);

  const handleSyncCatalogFromShopify = async () => {
    if (!selectedStore) return;
    setSyncingCatalog(true);
    try {
      const res = await fetch(`/api/admin/shopify/stores/${selectedStore.id}/sync-products`, {
        method: 'POST'
      });
      const data = await res.json();
      if (res.ok) {
        toast(
          `Catálogo ${selectedStore.storeLabel}: ${data.totalFound} produto(s) encontrado(s) (${data.imported} novo(s), ${data.updated} atualizado(s))!`,
          'success'
        );
        loadProducts();
      } else {
        toast(data.error || 'Erro ao puxar produtos da Shopify.', 'error');
      }
    } finally {
      setSyncingCatalog(false);
    }
  };

  const openCreateForm = () => {
    setEditingId(null);
    setNameEs('');
    setInternalNamePt('');
    setSku('');
    setImageUrl('');
    setVariantsText('');
    setProductScopeStoreId('GLOBAL');
    setShowForm(true);
  };

  const openEditForm = (p: Product) => {
    setEditingId(p.id);
    setNameEs(p.nameEs);
    setInternalNamePt(p.internalNamePt || '');
    setSku(p.sku || '');
    setImageUrl(p.imageUrl || '');
    setVariantsText(p.variants.join(', '));
    setProductScopeStoreId(p.shopifyStoreId || 'GLOBAL');
    setShowForm(true);
  };

  const handleMakeGlobal = async (p: Product) => {
    const res = await fetch(`/api/admin/products/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shopifyStoreId: null })
    });
    if (res.ok) {
      toast('Produto liberado para Todas as Lojas!', 'success');
      loadProducts();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUri = await compressImageFileToWebpDataUri(file);
      setImageUrl(dataUri);
      toast('Imagem otimizada em WebP pronta para salvar!', 'success');
    } catch {
      toast('Não foi possível processar esta imagem.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editingId ? `/api/admin/products/${editingId}` : '/api/admin/products';
      const method = editingId ? 'PATCH' : 'POST';
      const isGlobal = productScopeStoreId === 'GLOBAL';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nameEs,
          internalNamePt,
          sku,
          imageUrl,
          variantsText,
          shopifyStoreId: isGlobal ? null : productScopeStoreId,
          restrictToStore: !isGlobal
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao salvar produto.', 'error');
      } else {
        toast(
          editingId
            ? 'Produto atualizado!'
            : 'Produto cadastrado e disponível para todas as lojas!',
          'success'
        );
        setShowForm(false);
        loadProducts();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    const res = await fetch('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ duplicateFromId: id })
    });
    if (res.ok) {
      toast('Produto duplicado!', 'success');
      loadProducts();
    }
  };

  const handleToggleActive = async (p: Product) => {
    const res = await fetch(`/api/admin/products/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !p.isActive })
    });
    if (res.ok) {
      toast(p.isActive ? 'Produto ocultado.' : 'Produto reativado!', 'info');
      loadProducts();
    }
  };

  const handleDelete = async (p: Product) => {
    if (!confirm(`Remover "${p.nameEs}" do catálogo? (Os rastreios antigos não serão afetados)`))
      return;
    await fetch(`/api/admin/products/${p.id}`, { method: 'DELETE' });
    toast('Produto removido.', 'info');
    loadProducts();
  };

  const scopeTitle = selectedStore
    ? selectedStore.storeLabel
    : selectedStoreId === 'MANUAL'
      ? 'Produtos Manuais / Avulsos'
      : 'Todas as Lojas';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Catálogo de Produtos
            </h1>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-900 text-white">
              {showAllStores ? 'Todas as Lojas + Globais' : `${scopeTitle} + Globais`}
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            Produtos criados aqui ficam disponíveis para <strong>qualquer loja Shopify</strong> e não somem ao trocar de painel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selectedStore && (
            <button
              type="button"
              onClick={() => setShowAllStores((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs px-3.5 py-2.5 cursor-pointer"
            >
              {showAllStores
                ? `Filtrar: ${selectedStore.storeLabel} + Globais`
                : 'Mostrar Todos os Produtos'}
            </button>
          )}
          {selectedStore && !selectedStore.accessToken.startsWith('shpat_demo') && (
            <button
              type="button"
              onClick={handleSyncCatalogFromShopify}
              disabled={syncingCatalog}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs sm:text-sm px-4 py-2.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncingCatalog ? 'animate-spin' : ''}`} />
              {syncingCatalog ? 'Importando...' : 'Puxar Catálogo desta Shopify'}
            </button>
          )}
          <button
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm px-4 py-2.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Criar Novo Produto
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-blue-200 p-5 sm:p-6 shadow-md space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-bold text-base text-slate-900">
              {editingId ? 'Editar Produto' : 'Cadastrar Novo Produto'}
            </h2>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">Usar em:</label>
              <select
                value={productScopeStoreId}
                onChange={(e) => setProductScopeStoreId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              >
                <option value="GLOBAL">Todas as Lojas (Global)</option>
                {stores.map((st) => (
                  <option key={st.id} value={st.id}>
                    Loja: {st.storeLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome do Produto em Espanhol (Como o cliente vê no rastreio) *
              </label>
              <input
                type="text"
                value={nameEs}
                onChange={(e) => setNameEs(e.target.value)}
                required
                placeholder="Ex: Zapatillas Ortopédicas UltraComfort Pro™"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Apelido Interno (PT-BR - Opcional)
              </label>
              <input
                type="text"
                value={internalNamePt}
                onChange={(e) => setInternalNamePt(e.target.value)}
                placeholder="Ex: Tênis Ortopédico"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                SKU / Código de Referência
              </label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Ex: SHOE-01"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Variações Sugeridas (separadas por vírgula)
              </label>
              <input
                type="text"
                value={variantsText}
                onChange={(e) => setVariantsText(e.target.value)}
                placeholder="Ex: Negro - Talla 40, Gris - Talla 42, Kit 2 Unidades"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-8">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Foto do Produto (Cole a URL da imagem da Shopify ou envie do computador)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://cdn.shopify.com/s/files/..."
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
                />
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                  <Upload className="w-4 h-4" />
                  Subir Foto
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="sm:col-span-4 flex items-center gap-3">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-white"
                />
              ) : (
                <div className="w-16 h-16 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400">
                  <Package className="w-6 h-6" />
                </div>
              )}
              <span className="text-xs text-slate-500">
                Compatível 100% com Vercel (CDN Shopify ou WebP comprimido no banco).
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-5 py-2.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Cadastrar Produto'}
            </button>
          </div>
        </form>
      )}

      {/* Product Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((p) => (
          <div
            key={p.id}
            className={`bg-white rounded-2xl border p-4 shadow-2xs flex flex-col justify-between gap-4 ${
              p.isActive ? 'border-slate-200' : 'border-slate-200 opacity-60'
            }`}
          >
            <div className="flex items-start gap-3.5">
              {p.imageUrl ? (
                <img
                  src={p.imageUrl}
                  alt={p.nameEs}
                  className="w-20 h-20 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                  <Package className="w-8 h-8" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      p.isActive
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {p.isActive ? 'Ativo' : 'Inativo'}
                  </span>
                  {p.shopifyStoreLabel ? (
                    <>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 truncate max-w-[140px]">
                        {p.shopifyStoreLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleMakeGlobal(p)}
                        title="Tornar global para aparecer como Todas as Lojas"
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                      >
                        Liberar p/ todas
                      </button>
                    </>
                  ) : (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                      Todas as Lojas
                    </span>
                  )}
                  {p.sku && (
                    <span className="text-[11px] font-mono text-slate-400">{p.sku}</span>
                  )}
                </div>
                <h3 className="font-bold text-sm text-slate-900 mt-1 line-clamp-2">
                  {p.nameEs}
                </h3>
                {p.internalNamePt && (
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{p.internalNamePt}</p>
                )}
              </div>
            </div>

            {p.variants.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {p.variants.slice(0, 4).map((v) => (
                  <span
                    key={v}
                    className="text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md"
                  >
                    {v}
                  </span>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={() => handleToggleActive(p)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {p.isActive ? (
                  <>
                    <XCircle className="w-3.5 h-3.5 text-slate-400" /> Inativar
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Ativar
                  </>
                )}
              </button>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleDuplicate(p.id)}
                  title="Duplicar Produto"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  onClick={() => openEditForm(p)}
                  title="Editar Produto"
                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(p)}
                  title="Excluir Produto"
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}

        {!loading && products.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-sm">
            {selectedStore
              ? `Nenhum produto importado para "${selectedStore.storeLabel}" ainda. Clique em "Puxar Catálogo desta Shopify" acima.`
              : 'Nenhum produto cadastrado para este filtro.'}
          </div>
        )}
      </div>
    </div>
  );
}
