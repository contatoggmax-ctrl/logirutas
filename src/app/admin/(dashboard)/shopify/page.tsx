'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Store,
  Plus,
  Copy,
  RefreshCw,
  CheckCircle2,
  Trash2,
  Zap,
  HelpCircle,
  Edit3
} from 'lucide-react';
import { CountryCode, ShippingModel, ShopifyStore } from '@/lib/types';
import { COUNTRIES, COUNTRY_LIST } from '@/lib/constants/countries';
import { formatDateTimePt } from '@/lib/utils/dates';
import { useToast } from '@/components/ui/ToastProvider';

export default function AdminShopifyHubPage() {
  const { toast } = useToast();
  const router = useRouter();
  const [stores, setStores] = useState<ShopifyStore[]>([]);
  const [shippingModels, setShippingModels] = useState<ShippingModel[]>([]);
  const [showGuide, setShowGuide] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Store Form State
  const [storeLabel, setStoreLabel] = useState('');
  const [shopDomain, setShopDomain] = useState('');
  const [defaultCountry, setDefaultCountry] = useState<CountryCode>('MX');
  const [authMode, setAuthMode] = useState<'DEV_DASHBOARD' | 'LEGACY_TOKEN'>('DEV_DASHBOARD');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [defaultShippingModelId, setDefaultShippingModelId] = useState('sla-express-24-48');

  const loadStores = useCallback(async () => {
    const res = await fetch('/api/admin/shopify/stores');
    const data = await res.json();
    if (res.ok) {
      setStores(data.stores || []);
      setShippingModels(data.shippingModels || []);
    }
  }, []);

  useEffect(() => {
    loadStores();
  }, [loadStores]);

  const openNewStore = () => {
    setEditingId(null);
    setStoreLabel('');
    setShopDomain('');
    setDefaultCountry('MX');
    setAuthMode('DEV_DASHBOARD');
    setClientId('');
    setClientSecret('');
    setAccessToken('');
    setWebhookSecret('');
    setDefaultShippingModelId(shippingModels[0]?.id || 'sla-express-24-48');
    setShowForm(true);
  };

  const openEditStore = (st: ShopifyStore) => {
    setEditingId(st.id);
    setStoreLabel(st.storeLabel);
    setShopDomain(st.shopDomain);
    setDefaultCountry(st.defaultCountry);
    if (st.accessToken.startsWith('cc:')) {
      const rest = st.accessToken.slice(3);
      const sep = rest.indexOf(':');
      setAuthMode('DEV_DASHBOARD');
      setClientId(sep > 0 ? rest.slice(0, sep) : '');
      setClientSecret(sep > 0 ? rest.slice(sep + 1) : '');
      setAccessToken('');
    } else {
      setAuthMode('LEGACY_TOKEN');
      setClientId('');
      setClientSecret('');
      setAccessToken(st.accessToken);
    }
    setWebhookSecret(st.webhookSecret);
    setDefaultShippingModelId(st.defaultShippingModelId || 'sla-express-24-48');
    setShowForm(true);
  };

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingId
      ? `/api/admin/shopify/stores/${editingId}`
      : '/api/admin/shopify/stores';
    const method = editingId ? 'PATCH' : 'POST';

    const serializedToken =
      authMode === 'DEV_DASHBOARD'
        ? `cc:${clientId.trim()}:${clientSecret.trim()}`
        : accessToken.trim();

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeLabel,
        shopDomain,
        defaultCountry,
        accessToken: serializedToken,
        webhookSecret: webhookSecret || (authMode === 'DEV_DASHBOARD' ? clientSecret.trim() : ''),
        defaultShippingModelId
      })
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Erro ao salvar loja Shopify.', 'error');
      return;
    }
    toast(editingId ? 'Loja atualizada!' : 'Loja Shopify conectada!', 'success');
    setShowForm(false);
    loadStores();
  };

  const handleTestStore = async (st: ShopifyStore) => {
    setBusyId(st.id);
    try {
      const res = await fetch(`/api/admin/shopify/stores/${st.id}/test`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        toast(data.message, data.mode === 'LIVE' ? 'success' : 'info');
      } else {
        toast(data.error || 'Falha ao conectar na Shopify.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncOrders = async (st: ShopifyStore) => {
    setBusyId(st.id);
    try {
      const res = await fetch(`/api/admin/shopify/stores/${st.id}/sync`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        toast(
          `Sincronização concluída (${data.mode}): ${data.imported} novo(s) pedido(s) na fila de aprovação!`,
          'success'
        );
        loadStores();
      } else {
        toast(data.error || 'Erro ao sincronizar.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulateWebhook = async (country: CountryCode, storeId?: string) => {
    setBusyId(storeId || country);
    try {
      const res = await fetch('/api/admin/shopify/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ countryCode: country, storeId })
      });
      const data = await res.json();
      if (res.ok) {
        toast(
          `Pedido Shopify ${data.orderNumber} (${country}) recebido! Código pré-gerado: ${data.trackingCode}`,
          'success'
        );
        router.push('/admin');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteStore = async (st: ShopifyStore) => {
    if (!confirm(`Desconectar a loja "${st.storeLabel}"?`)) return;
    await fetch(`/api/admin/shopify/stores/${st.id}`, { method: 'DELETE' });
    toast('Loja desconectada.', 'info');
    loadStores();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Central Multi-Lojas Shopify
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Conecte suas lojas do Chile, México, Colômbia e Argentina via Custom App privado. Os pedidos caem automaticamente na fila para sua aprovação em 1 clique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
            {showGuide ? 'Ocultar Tutorial' : 'Como Criar Custom App (2 min)'}
          </button>
          <button
            onClick={openNewStore}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-4 py-2.5 shadow-sm whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Conectar Loja Shopify
          </button>
        </div>
      </div>

      {/* Step-by-Step Setup Tutorial */}
      {showGuide && (
        <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-4 border border-slate-800">
          <h2 className="font-bold text-base text-blue-300">
            Passo a Passo: Conectando cada Loja Shopify sem precisar publicar App
          </h2>
          <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm text-slate-200 leading-relaxed">
            <li>
              Na tela do <strong>Dev Dashboard da Shopify</strong>, clique em <strong>&ldquo;Criar app manualmente&rdquo;</strong> (não precisa rodar CLI no terminal). Dê o nome de <code className="bg-slate-800 px-1.5 py-0.5 rounded text-blue-300">LogiRutas</code>.
            </li>
            <li>
              Na aba de <strong>Configuração / Versões</strong> do app, marque os escopos da API Admin:{' '}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-300">read_orders</code>,{' '}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-300">write_orders</code>,{' '}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-300">read_products</code>,{' '}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-300">read_fulfillments</code>,{' '}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-300">write_fulfillments</code>,{' '}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-300">
                read_merchant_managed_fulfillment_orders
              </code>{' '}
              e{' '}
              <code className="bg-slate-800 px-1.5 py-0.5 rounded text-emerald-300">
                write_merchant_managed_fulfillment_orders
              </code>.
            </li>
            <li>
              Clique em <strong>Liberar versão (Release)</strong> → <strong>Instalar na loja</strong> → vá em <strong>Configurações / Credenciais</strong> do app e copie o <strong>Client ID</strong> e o <strong>Client Secret</strong> para colar abaixo!
            </li>
            <li>
              Para receber pedidos em tempo real, no painel da sua loja vá em <strong>Configurações → Notificações → Webhooks → Criar webhook</strong>, escolha <strong>Pagamento do pedido (orders/paid)</strong> (ou Criação do pedido), formato JSON, e cole a <strong>URL de Webhook exclusiva</strong> exibida no card da loja!
            </li>
          </ol>
        </div>
      )}

      {/* Instant Webhook Simulator Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-xs text-slate-900 uppercase tracking-wider">
            Ambiente de Homologação (Simulador de Webhook)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Gere uma ordem de teste para validar importação de endereço, foto do produto e fila semi-automática.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 shrink-0">
          {COUNTRY_LIST.map((c) => (
            <button
              key={c.code}
              onClick={() => handleSimulateWebhook(c.code)}
              disabled={busyId === c.code}
              className="h-8 inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-50 hover:bg-slate-900 hover:text-white border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span className="font-mono text-[10px] font-bold">{c.code}</span>
              <span>Simular {c.namePt}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Add / Edit Store Form */}
      {showForm && (
        <form
          onSubmit={handleSaveStore}
          className="bg-white rounded-2xl border border-blue-200 p-6 shadow-md space-y-4"
        >
          <h2 className="font-bold text-base text-slate-900">
            {editingId ? 'Editar Loja Shopify' : 'Conectar Nova Loja Shopify'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome Identificador *
              </label>
              <input
                type="text"
                value={storeLabel}
                onChange={(e) => setStoreLabel(e.target.value)}
                required
                placeholder="Ex: Loja Colômbia Oficial"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Domínio myshopify.com *
              </label>
              <input
                type="text"
                value={shopDomain}
                onChange={(e) => setShopDomain(e.target.value)}
                required
                placeholder="sualoja-co.myshopify.com"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                País Padrão da Loja *
              </label>
              <select
                value={defaultCountry}
                onChange={(e) => setDefaultCountry(e.target.value as CountryCode)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm bg-white"
              >
                {COUNTRY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.namePt} ({c.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-600">Método de autenticação:</span>
            <button
              type="button"
              onClick={() => setAuthMode('DEV_DASHBOARD')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                authMode === 'DEV_DASHBOARD'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Dev Dashboard Shopify (Client ID + Secret)
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('LEGACY_TOKEN')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                authMode === 'LEGACY_TOKEN'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Token Estático Legado (shpat_...)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {authMode === 'DEV_DASHBOARD' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client ID (Dev Dashboard) *
                  </label>
                  <input
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    required
                    placeholder="Cole o Client ID do app"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client Secret (shpss_...) *
                  </label>
                  <input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    required
                    placeholder="Cole o Client Secret"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Admin API Access Token (shpat_...) *
                </label>
                <input
                  type="password"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  required
                  placeholder="shpat_xxxxxxxxxxxxxxxx"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Webhook Secret (Opcional — se vazio usa o Client Secret)
              </label>
              <input
                type="text"
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder="Assinatura HMAC dos Webhooks"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Modelo de Frete Padrão (Fallback)
              </label>
              <select
                value={defaultShippingModelId}
                onChange={(e) => setDefaultShippingModelId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm bg-white"
              >
                {shippingModels.map((sm) => (
                  <option key={sm.id} value={sm.id}>
                    {sm.namePt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-5 py-2.5 cursor-pointer"
            >
              Salvar Loja Shopify
            </button>
          </div>
        </form>
      )}

      {/* Connected Stores Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {stores.map((st) => {
          const c = COUNTRIES[st.defaultCountry] || COUNTRIES.MX;
          const webhookUrl =
            typeof window !== 'undefined'
              ? `${window.location.origin}/api/webhooks/shopify/${st.id}`
              : `/api/webhooks/shopify/${st.id}`;
          const isDemo = st.accessToken.startsWith('shpat_demo');

          return (
            <div
              key={st.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-md bg-slate-900 text-white flex items-center justify-center font-mono text-xs font-bold shrink-0">
                    {c.code}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900">{st.storeLabel}</h3>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isDemo
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isDemo ? 'DEMO' : 'PRODUÇÃO'}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-500">{st.shopDomain}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditStore(st)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    title="Configurar token e loja"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteStore(st)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                    title="Remover loja"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Webhook Endpoint Box */}
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  URL de Webhook desta Loja (orders/paid ou orders/create)
                </span>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono text-slate-700 truncate flex-1">
                    {webhookUrl}
                  </code>
                  <button
                    onClick={async () => {
                      await navigator.clipboard.writeText(webhookUrl);
                      toast('URL de Webhook copiada!', 'success');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">
                  Último sync: {st.lastSyncAt ? formatDateTimePt(st.lastSyncAt) : 'Nunca'}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleTestStore(st)}
                    disabled={busyId === st.id}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Testar Conexão
                  </button>
                  <button
                    onClick={() => handleSyncOrders(st)}
                    disabled={busyId === st.id}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyId === st.id ? 'animate-spin' : ''}`} />
                    Puxar Pedidos Agora
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {stores.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-slate-200 text-sm text-slate-500">
            <Store className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            Nenhuma loja Shopify cadastrada. Clique em &ldquo;Conectar Loja Shopify&rdquo; acima.
          </div>
        )}
      </div>
    </div>
  );
}
