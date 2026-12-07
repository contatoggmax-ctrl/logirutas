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
  HelpCircle,
  Edit3,
  ExternalLink,
  Webhook,
  ShieldCheck
} from 'lucide-react';
import { CountryCode, ShippingModel, ShopifyStore } from '@/lib/types';
import { COUNTRIES, COUNTRY_LIST } from '@/lib/constants/countries';
import { formatDateTimePt } from '@/lib/utils/dates';
import { useToast } from '@/components/ui/ToastProvider';
import { useAdminStore } from '@/components/admin/AdminStoreContext';

const REQUIRED_SCOPES_TEXT =
  'read_orders, write_orders, read_products, read_locations, read_fulfillments, write_fulfillments, read_merchant_managed_fulfillment_orders, write_merchant_managed_fulfillment_orders, read_assigned_fulfillment_orders, write_assigned_fulfillment_orders, read_third_party_fulfillment_orders, write_third_party_fulfillment_orders';

type AuthMode = 'OAUTH' | 'CLIENT_CREDENTIALS' | 'LEGACY_TOKEN';

export default function AdminShopifyHubPage() {
  const { toast } = useToast();
  const router = useRouter();
  const { setSelectedStoreId, refreshStores: refreshGlobalStores, notifyDataSynced } = useAdminStore();
  const [stores, setStores] = useState<ShopifyStore[]>([]);
  const [shippingModels, setShippingModels] = useState<ShippingModel[]>([]);
  const [envCredentialsConfigured, setEnvCredentialsConfigured] = useState(false);
  const [originUrl, setOriginUrl] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Store Form State
  const [storeLabel, setStoreLabel] = useState('');
  const [shopDomain, setShopDomain] = useState('');
  const [defaultCountry, setDefaultCountry] = useState<CountryCode>('MX');
  const [authMode, setAuthMode] = useState<AuthMode>('OAUTH');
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
      setEnvCredentialsConfigured(Boolean(data.envCredentialsConfigured));
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOriginUrl(window.location.origin);
      const params = new URLSearchParams(window.location.search);
      const oauthStatus = params.get('oauth');
      if (oauthStatus === 'success') {
        const stName = params.get('store') || 'Loja Shopify';
        const wh = params.get('webhook');
        toast(
          wh === 'auto'
            ? `${stName} autorizada com sucesso (shpat_ permanente) e Webhook orders/paid ativado automaticamente!`
            : `${stName} autorizada com sucesso (shpat_ permanente salvo)!`,
          'success'
        );
        window.history.replaceState({}, '', '/admin/shopify');
      } else if (oauthStatus === 'error') {
        const msg = params.get('message') || 'Falha ao autorizar app na Shopify.';
        toast(msg, 'error');
        window.history.replaceState({}, '', '/admin/shopify');
      }
    }
    loadStores();
  }, [loadStores, toast]);

  const callbackUrl = originUrl
    ? `${originUrl}/api/shopify/callback`
    : 'https://seu-dominio.com/api/shopify/callback';

  const openNewStore = () => {
    setEditingId(null);
    setStoreLabel('');
    setShopDomain('');
    setDefaultCountry('MX');
    setAuthMode('OAUTH');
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

    if (st.accessToken === 'CLIENT_CREDENTIALS' || st.accessToken.startsWith('cc:')) {
      setAuthMode('CLIENT_CREDENTIALS');
      if (st.accessToken.startsWith('cc:')) {
        const rest = st.accessToken.slice(3);
        const sep = rest.indexOf(':');
        setClientId(st.clientId || (sep > 0 ? rest.slice(0, sep) : ''));
        setClientSecret(st.clientSecret || (sep > 0 ? rest.slice(sep + 1) : ''));
      } else {
        setClientId(st.clientId || '');
        setClientSecret(st.clientSecret || '');
      }
      setAccessToken('');
    } else if (
      st.accessToken === 'PENDING_OAUTH' ||
      st.clientId ||
      st.accessToken.startsWith('shpat_demo')
    ) {
      setAuthMode('OAUTH');
      setClientId(st.clientId || '');
      setClientSecret(st.clientSecret || '');
      setAccessToken('');
    } else {
      setAuthMode('LEGACY_TOKEN');
      setClientId(st.clientId || '');
      setClientSecret(st.clientSecret || '');
      setAccessToken(st.accessToken);
    }

    setWebhookSecret(
      st.webhookSecret === 'whsec_optional' || st.webhookSecret === st.clientSecret
        ? ''
        : st.webhookSecret
    );
    setDefaultShippingModelId(st.defaultShippingModelId || 'sla-express-24-48');
    setShowForm(true);
  };

  const saveStoreInternal = async (skipOAuthRedirect: boolean) => {
    setSavingForm(true);
    try {
      const url = editingId
        ? `/api/admin/shopify/stores/${editingId}`
        : '/api/admin/shopify/stores';
      const method = editingId ? 'PATCH' : 'POST';

      let tokenToSave = accessToken.trim();
      if (authMode === 'OAUTH') {
        tokenToSave = 'PENDING_OAUTH';
      } else if (authMode === 'CLIENT_CREDENTIALS') {
        tokenToSave = 'CLIENT_CREDENTIALS';
      }

      const payload: Record<string, unknown> = {
        storeLabel,
        shopDomain: shopDomain.trim() || `${storeLabel.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'loja'}.myshopify.com`,
        defaultCountry,
        clientId: clientId.trim() || null,
        clientSecret: clientSecret.trim() || null,
        webhookSecret: webhookSecret.trim() || clientSecret.trim() || 'whsec_optional',
        defaultShippingModelId
      };

      // When editing an already-authorized OAuth store without changing mode, keep its active token unless re-authorizing
      if (authMode === 'OAUTH') {
        const existing = editingId ? stores.find((s) => s.id === editingId) : null;
        const hasValidToken =
          existing &&
          existing.accessToken !== 'PENDING_OAUTH' &&
          existing.accessToken !== 'CLIENT_CREDENTIALS' &&
          !existing.accessToken.startsWith('cc:') &&
          !existing.accessToken.startsWith('shpat_demo');
        if (hasValidToken && existing) {
          payload.accessToken = existing.accessToken;
        } else {
          payload.accessToken = 'PENDING_OAUTH';
        }
      } else {
        payload.accessToken = tokenToSave;
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao salvar loja Shopify.', 'error');
        return;
      }

      const savedStore: ShopifyStore = data.store;

      // Redirect straight to Shopify OAuth screen if OAuth mode was chosen and store needs authorization
      if (authMode === 'OAUTH' && !skipOAuthRedirect) {
        const needsOAuth =
          savedStore.accessToken === 'PENDING_OAUTH' ||
          savedStore.accessToken.startsWith('shpat_demo');
        if (needsOAuth) {
          toast('Redirecionando para autorização oficial da Shopify...', 'info');
          window.location.href = `/api/shopify/install?storeId=${encodeURIComponent(savedStore.id)}`;
          return;
        }
      }

      // If Client Credentials mode on HTTPS, also try registering webhook automatically
      if (authMode === 'CLIENT_CREDENTIALS' && savedStore?.id) {
        fetch(`/api/admin/shopify/stores/${savedStore.id}/webhooks`, { method: 'POST' })
          .then(() => loadStores())
          .catch(() => {});
      }

      toast(
        skipOAuthRedirect
          ? 'Credenciais salvas! Agora clique em "Install app" lá no Dev Dashboard da Shopify para conectar automaticamente.'
          : editingId
            ? 'Loja atualizada!'
            : 'Loja Shopify salva!',
        'success'
      );
      setShowForm(false);
      loadStores();
      refreshGlobalStores();
    } finally {
      setSavingForm(false);
    }
  };

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveStoreInternal(false);
  };

  const handleAuthorizeOAuthNow = (st: ShopifyStore) => {
    window.location.href = `/api/shopify/install?storeId=${encodeURIComponent(st.id)}`;
  };

  const handleRegisterWebhooks = async (st: ShopifyStore) => {
    setBusyId(st.id);
    try {
      const res = await fetch(`/api/admin/shopify/stores/${st.id}/webhooks`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        toast(data.message || 'Webhook registrado automaticamente!', 'success');
        loadStores();
        refreshGlobalStores();
        notifyDataSynced();
      } else {
        toast(data.error || 'Falha ao registrar webhook automático.', 'error');
      }
    } finally {
      setBusyId(null);
    }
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
        const extra = data.failed
          ? ` (${data.failed} falha: ${data.firstError || 'verifique dados'})`
          : '';
        toast(
          `Shopify retornou ${data.totalFound ?? data.imported} pedido(s) não processado(s): ${data.imported} novo(s) importado(s) e ${data.skipped || 0} já na fila!${extra}`,
          data.failed ? 'info' : 'success'
        );
        loadStores();
        refreshGlobalStores();
        notifyDataSynced();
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
    refreshGlobalStores();
  };

  const getStoreAuthBadge = (st: ShopifyStore) => {
    if (st.accessToken.startsWith('shpat_demo')) {
      return { label: 'DEMO', cls: 'bg-amber-100 text-amber-800' };
    }
    if (st.accessToken === 'PENDING_OAUTH') {
      return { label: 'OAUTH PENDENTE', cls: 'bg-amber-100 text-amber-800' };
    }
    if (st.accessToken === 'CLIENT_CREDENTIALS' || st.accessToken.startsWith('cc:')) {
      return { label: 'CLIENT CREDENTIALS', cls: 'bg-blue-100 text-blue-800' };
    }
    return { label: 'OAUTH ATIVO (shpat_)', cls: 'bg-emerald-100 text-emerald-800' };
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
            Conecte suas lojas via OAuth Oficial 1-Clique (gera token <code className="font-mono text-xs">shpat_</code> permanente e ativa o webhook <code className="font-mono text-xs">orders/paid</code> automaticamente).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
            {showGuide ? 'Ocultar Checklist Dev Dashboard' : 'Checklist Dev Dashboard (2 min)'}
          </button>
          <button
            onClick={openNewStore}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm px-4 py-2.5 shadow-sm whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Conectar Loja Shopify
          </button>
        </div>
      </div>

      {/* Step-by-Step Dev Dashboard Checklist */}
      {showGuide && (
        <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-4 border border-slate-800">
          <h2 className="font-bold text-base text-blue-300">
            Checklist Oficial no Dev Dashboard da Shopify (OAuth + Webhook Automático)
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-3 space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                1. URL do App (no Dev Dashboard)
              </span>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs font-mono text-emerald-300 truncate">
                  {originUrl || 'https://seu-dominio.com'}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(originUrl || 'https://seu-dominio.com');
                    toast('URL do App copiada!', 'success');
                  }}
                  className="text-xs font-semibold text-blue-300 hover:underline shrink-0 cursor-pointer"
                >
                  Copiar
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-3 space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                2. URL de Redirecionamento Permitida (Callback OAuth)
              </span>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs font-mono text-emerald-300 truncate">{callbackUrl}</code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(callbackUrl);
                    toast('URL de Callback copiada!', 'success');
                  }}
                  className="text-xs font-semibold text-blue-300 hover:underline shrink-0 cursor-pointer"
                >
                  Copiar
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                3. Escopos da API Admin (separados por vírgula)
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(REQUIRED_SCOPES_TEXT);
                  toast('Lista de escopos copiada!', 'success');
                }}
                className="text-xs font-semibold text-blue-300 hover:underline shrink-0 cursor-pointer"
              >
                Copiar Escopos
              </button>
            </div>
            <code className="text-xs font-mono text-slate-200 block break-all">
              {REQUIRED_SCOPES_TEXT}
            </code>
          </div>

          <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-slate-200 leading-relaxed">
            <li>
              No Dev Dashboard, desmarque <strong>Embed app in Shopify admin</strong>, cole as URLs e os Escopos acima e clique em <strong>Release</strong>.
            </li>
            <li>
              Na aba <strong>Settings</strong> do app no Dev Dashboard, copie o <strong>Client ID</strong> e o <strong>Client Secret</strong>.
            </li>
            <li>
              Clique em <strong>Conectar Loja Shopify</strong> abaixo, preencha o domínio <code className="bg-slate-800 px-1 rounded">.myshopify.com</code> e clique em <strong>Conectar e Autorizar na Shopify</strong> — o token <code className="bg-slate-800 px-1 rounded">shpat_</code> e o webhook <code className="bg-slate-800 px-1 rounded">orders/paid</code> serão configurados sozinhos!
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
          className="bg-white rounded-2xl border border-slate-300 p-6 shadow-md space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-bold text-base text-slate-900">
              {editingId ? 'Editar Loja Shopify' : 'Conectar Nova Loja Shopify'}
            </h2>
            {envCredentialsConfigured && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                <ShieldCheck className="w-3.5 h-3.5" />
                SHOPIFY_CLIENT_ID / SECRET globais ativos no .env
              </span>
            )}
          </div>

          {/* Callback URL Quick Copy Box */}
          {authMode === 'OAUTH' && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-700 block">
                  URL de redirecionamento permitida para cadastrar no Dev Dashboard:
                </span>
                <code className="text-xs font-mono text-blue-700 break-all">{callbackUrl}</code>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(callbackUrl);
                  toast('URL de Callback copiada!', 'success');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copiar Callback
              </button>
            </div>
          )}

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
                placeholder="Ex: Mochidad Oficial"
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
                placeholder="mochidad.myshopify.com"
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

          {/* Auth Mode Tabs */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-600">
              Modo de Conexão com a Shopify:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAuthMode('OAUTH')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                  authMode === 'OAUTH'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                OAuth Oficial + Webhook Auto (Recomendado)
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('CLIENT_CREDENTIALS')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                  authMode === 'CLIENT_CREDENTIALS'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Client Credentials Direto (Mesma Organização)
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('LEGACY_TOKEN')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                  authMode === 'LEGACY_TOKEN'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Token Manual (shpat_...)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {authMode !== 'LEGACY_TOKEN' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client ID {envCredentialsConfigured ? '(Opcional — usa .env)' : '*'}
                  </label>
                  <input
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    required={!envCredentialsConfigured && !editingId}
                    placeholder="Client ID do Dev Dashboard"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client Secret {envCredentialsConfigured ? '(Opcional — usa .env)' : '*'}
                  </label>
                  <input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    required={!envCredentialsConfigured && !editingId}
                    placeholder="shpss_xxxxxxxxxxxxxxxx"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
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
                Modelo de Frete Padrão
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Webhook Secret (Opcional)
              </label>
              <input
                type="text"
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder="Automático via Client Secret"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Cancelar
            </button>
            {authMode === 'OAUTH' && (
              <button
                type="button"
                disabled={savingForm}
                onClick={() => saveStoreInternal(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold px-4 py-2.5 cursor-pointer disabled:opacity-50"
              >
                Salvar p/ Instalar via Dev Dashboard
              </button>
            )}
            <button
              type="submit"
              disabled={savingForm}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-5 py-2.5 cursor-pointer disabled:opacity-50"
            >
              {authMode === 'OAUTH' && !editingId ? (
                <>
                  <ExternalLink className="w-3.5 h-3.5" />
                  Conectar e Autorizar na Shopify
                </>
              ) : (
                'Salvar Loja Shopify'
              )}
            </button>
          </div>
        </form>
      )}

      {/* Connected Stores Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {stores.map((st) => {
          const c = COUNTRIES[st.defaultCountry] || COUNTRIES.MX;
          const webhookUrl = originUrl
            ? `${originUrl}/api/webhooks/shopify/${st.id}`
            : `/api/webhooks/shopify/${st.id}`;
          const badge = getStoreAuthBadge(st);
          const isDemoOrPending =
            st.accessToken.startsWith('shpat_demo') || st.accessToken === 'PENDING_OAUTH';
          const canRunOAuth = Boolean(st.clientId || envCredentialsConfigured);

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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-bold text-base text-slate-900">{st.storeLabel}</h3>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {st.webhooksRegistered && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                          WEBHOOK AUTO
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-mono text-slate-500">{st.shopDomain}</p>
                    {st.clientId && (
                      <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                        Client ID: {st.clientId.slice(0, 8)}...{st.clientId.slice(-6)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditStore(st)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    title="Configurar credenciais e loja"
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
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Endpoint de Webhook (orders/paid)
                  </span>
                  {!isDemoOrPending && !st.webhooksRegistered && (
                    <button
                      type="button"
                      onClick={() => handleRegisterWebhooks(st)}
                      disabled={busyId === st.id}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      <Webhook className="w-3 h-3" />
                      Registrar Webhook Automaticamente
                    </button>
                  )}
                </div>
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

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => {
                      setSelectedStoreId(st.id);
                      router.push('/admin');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-900 cursor-pointer"
                  >
                    Abrir Painel desta Loja →
                  </button>

                  {canRunOAuth && (
                    <button
                      onClick={() => handleAuthorizeOAuthNow(st)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        st.accessToken === 'PENDING_OAUTH' || st.accessToken.startsWith('shpat_demo')
                          ? 'bg-blue-600 hover:bg-blue-700 text-white'
                          : 'border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
                      }`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {st.accessToken === 'PENDING_OAUTH' || st.accessToken.startsWith('shpat_demo')
                        ? 'Autorizar na Shopify'
                        : 'Reautorizar OAuth'}
                    </button>
                  )}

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
