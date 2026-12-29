'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Plug,
  CheckCircle2,
  Copy,
  RefreshCw,
  Trash2,
  Edit3,
  DownloadCloud,
  Mail,
  Send,
  ShieldCheck,
  Upload
} from 'lucide-react';
import { AppmaxAccount, CountryCode, Product, ShippingModel } from '@/lib/types';
import { COUNTRY_LIST } from '@/lib/constants/countries';
import { useToast } from '@/components/ui/ToastProvider';

export default function AdminAppmaxPage() {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<AppmaxAccount[]>([]);
  const [shippingModels, setShippingModels] = useState<ShippingModel[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [originUrl, setOriginUrl] = useState('https://logirutas.vercel.app');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [accountLabel, setAccountLabel] = useState('Appmax Principal');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [externalId, setExternalId] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [environment, setEnvironment] = useState<'production' | 'sandbox'>('production');
  const [defaultCountry, setDefaultCountry] = useState<CountryCode>('AR');
  const [defaultShippingModelId, setDefaultShippingModelId] = useState('sla-express-24-48');
  const [defaultProductId, setDefaultProductId] = useState('');
  const [defaultVariantLabel, setDefaultVariantLabel] = useState('');
  const [defaultPartnerHandoff, setDefaultPartnerHandoff] = useState(false);
  const [defaultAbsentRetry, setDefaultAbsentRetry] = useState(false);
  const [autoSendEmail, setAutoSendEmail] = useState(true);
  const [autoPushTracking, setAutoPushTracking] = useState(true);
  const [saving, setSaving] = useState(false);

  // Unified 100%-API multi-store lookup & push state
  const [unifiedIds, setUnifiedIds] = useState('');
  const [unifiedSendEmail, setUnifiedSendEmail] = useState(true);
  const [unifiedPushTracking, setUnifiedPushTracking] = useState(true);
  const [unifiedBusy, setUnifiedBusy] = useState(false);
  const [unifiedResults, setUnifiedResults] = useState<
    Array<{
      orderId: string;
      ok: boolean;
      matchedStoreLabel?: string;
      created?: boolean;
      linkedExisting?: boolean;
      trackingCode?: string;
      emailSent?: boolean;
      appmaxSynced?: boolean;
      error?: string;
      preview?: {
        orderId: string;
        status: string;
        customerName: string;
        customerEmail: string;
        customerPhone: string | null;
        customerDocument: string | null;
        countryCode: string;
        addressSummary: string;
        productsSummary: string;
        alreadyImported: boolean;
        existingTrackingCode: string | null;
        matchReason?: string | null;
        appmaxSyncStatus?: string | null;
      };
    }>
  >([]);

  // Per-account action states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [orderIdsByAccount, setOrderIdsByAccount] = useState<Record<string, string>>({});
  const [importResults, setImportResults] = useState<
    Record<
      string,
      Array<{
        orderId: string;
        ok: boolean;
        created?: boolean;
        linkedExisting?: boolean;
        trackingCode?: string;
        emailSent?: boolean;
        appmaxSynced?: boolean;
        error?: string;
        preview?: {
          orderId: string;
          status: string;
          customerName: string;
          customerEmail: string;
          customerPhone: string | null;
          customerDocument: string | null;
          countryCode: string;
          addressSummary: string;
          productsSummary: string;
          alreadyImported: boolean;
          existingTrackingCode: string | null;
          matchReason?: string | null;
          appmaxSyncStatus?: string | null;
        };
      }>
    >
  >({});

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOriginUrl(window.location.origin);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/appmax/accounts');
      const data = await res.json();
      if (res.ok) {
        setAccounts(data.accounts || []);
        setShippingModels(data.shippingModels || []);
        setProducts(data.products || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resetForm = () => {
    setEditingId(null);
    setAccountLabel('Appmax Principal');
    setClientId('');
    setClientSecret('');
    setExternalId('');
    setWebhookSecret('');
    setEnvironment('production');
    setDefaultCountry('AR');
    setDefaultShippingModelId(shippingModels[0]?.id || 'sla-express-24-48');
    setDefaultProductId('');
    setDefaultVariantLabel('');
    setDefaultPartnerHandoff(false);
    setDefaultAbsentRetry(false);
    setAutoSendEmail(true);
    setAutoPushTracking(true);
  };

  const handleEdit = (acc: AppmaxAccount) => {
    setEditingId(acc.id);
    setAccountLabel(acc.accountLabel);
    setClientId(acc.clientId);
    setClientSecret('');
    setExternalId(acc.externalId || '');
    setWebhookSecret(acc.webhookSecret || '');
    setEnvironment(acc.environment);
    setDefaultCountry(acc.defaultCountry);
    setDefaultShippingModelId(acc.defaultShippingModelId || 'sla-express-24-48');
    setDefaultProductId(acc.defaultProductId || '');
    setDefaultVariantLabel(acc.defaultVariantLabel || '');
    setDefaultPartnerHandoff(acc.defaultPartnerHandoff);
    setDefaultAbsentRetry(acc.defaultAbsentRetry);
    setAutoSendEmail(acc.autoSendEmail);
    setAutoPushTracking(acc.autoPushTracking);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || (!editingId && !clientSecret.trim())) {
      toast('Preencha o Client ID e o Secret da Appmax.', 'error');
      return;
    }

    setSaving(true);
    try {
      const url = editingId
        ? `/api/admin/appmax/accounts/${editingId}`
        : '/api/admin/appmax/accounts';
      const method = editingId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountLabel,
          clientId,
          clientSecret: clientSecret || undefined,
          externalId,
          webhookSecret,
          environment,
          defaultCountry,
          defaultShippingModelId,
          defaultProductId: defaultProductId || null,
          defaultVariantLabel: defaultVariantLabel || null,
          defaultPartnerHandoff,
          defaultAbsentRetry,
          autoSendEmail,
          autoPushTracking
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao salvar conta Appmax.', 'error');
        return;
      }

      toast(
        editingId ? 'Configuração Appmax atualizada!' : 'Conta Appmax salva com sucesso!',
        'success'
      );
      resetForm();
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (acc: AppmaxAccount) => {
    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/admin/appmax/accounts/${acc.id}/test`, {
        method: 'POST'
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        toast(data.apiMessage || 'Conexão OAuth2 validada com a Appmax!', 'success');
        await loadData();
      } else {
        toast(data.error || data.apiMessage || 'Falha na autenticação Appmax.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUnifiedLookup = async (previewOnly: boolean) => {
    const raw = unifiedIds.trim();
    if (!raw) {
      toast('Cole um ou mais IDs de pedidos ou carregue o CSV de pendentes da Appmax.', 'error');
      return;
    }

    setUnifiedBusy(true);
    try {
      const res = await fetch('/api/admin/appmax/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderIds: raw,
          previewOnly,
          sendEmail: unifiedSendEmail,
          pushTracking: unifiedPushTracking
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao consultar API da Appmax.', 'error');
        return;
      }
      setUnifiedResults(data.results || []);
      if (previewOnly) {
        toast(
          data.foundCount > 0
            ? `${data.foundCount} de ${data.total} pedido(s) localizado(s) via API! Confira os dados abaixo.`
            : 'Nenhum pedido encontrado nas credenciais conectadas. Veja o aviso abaixo.',
          data.foundCount > 0 ? 'success' : 'error'
        );
      } else {
        toast(
          `Concluído via API! ${data.syncedCount || 0} código(s) gravado(s) direto na Appmax (${data.linkedCount || 0} vinculado(s), ${data.importedCount || 0} criado(s)).`,
          'success'
        );
      }
    } finally {
      setUnifiedBusy(false);
    }
  };

  const handleImportByIds = async (acc: AppmaxAccount, previewOnly: boolean) => {
    const raw = (orderIdsByAccount[acc.id] || '').trim();
    if (!raw) {
      toast('Digite um ou mais IDs de pedidos Appmax (ex: 137514411).', 'error');
      return;
    }

    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/admin/appmax/accounts/${acc.id}/import-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderIds: raw,
          previewOnly,
          sendEmail: acc.autoSendEmail,
          pushTracking: acc.autoPushTracking
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao consultar pedidos na Appmax.', 'error');
        return;
      }
      setImportResults((prev) => ({ ...prev, [acc.id]: data.results || [] }));
      if (previewOnly) {
        const okCount = (data.results || []).filter((r: { ok: boolean }) => r.ok).length;
        toast(
          okCount > 0
            ? `${okCount} pedido(s) encontrado(s) na Appmax! Confira os dados abaixo antes de gerar.`
            : 'Nenhum pedido encontrado para esta loja na Appmax. Veja o detalhe abaixo.',
          okCount > 0 ? 'success' : 'error'
        );
      } else {
        toast(
          `${data.imported || 0} novo(s) pedido(s) importado(s) direto da Appmax (${data.total} consultado(s))!`,
          'success'
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (acc: AppmaxAccount) => {
    if (!confirm(`Remover a integração Appmax "${acc.accountLabel}"?`)) return;
    await fetch(`/api/admin/appmax/accounts/${acc.id}`, { method: 'DELETE' });
    toast('Integração Appmax removida.', 'info');
    loadData();
  };

  const copyText = (val: string, label: string) => {
    navigator.clipboard.writeText(val);
    toast(`${label} copiado!`, 'success');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Integrações Appmax (API + Webhook Direto)
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Receba pedidos pagos direto da Appmax em tempo real, envie o e-mail automático com código e link de rastreio para o cliente e devolva o código de rastreio direto para a Appmax sem precisar subir CSV.
        </p>
      </div>

      {/* Unified 100%-API Multi-Store Panel */}
      {accounts.length > 0 && (
        <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl border border-slate-700 p-5 sm:p-6 shadow-sm text-white space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300 mb-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                MODO 100% VIA API (TODAS AS {accounts.length} LOJA(S) CONECTADAS)
              </div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                Busca, Prévia &amp; Envio Automático de Rastreio direto via API Appmax
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Cole qualquer ID de pedido (ou suba o CSV de pendentes da Appmax). O sistema descobre sozinho a loja dona do pedido via API, cruza com rastreios já criados na Shopify por e-mail/CPF (ou cria um novo + envia e-mail) e grava o rastreio direto na Appmax via <code className="font-mono text-emerald-300">POST /v1/orders/shipping-tracking-code</code> — sem precisar subir CSV na Appmax e sem precisar de Webhook.
              </p>
            </div>

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-white cursor-pointer shrink-0">
              <Upload className="w-4 h-4 text-emerald-400" />
              Subir CSV de Pendentes da Appmax
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const text = await file.text();
                  const ids = Array.from(
                    new Set(
                      text
                        .split(/[\s,;|\n"']+/)
                        .map((x) => x.trim().replace(/^#/, ''))
                        .filter((x) => /^\d{5,15}$/.test(x))
                    )
                  );
                  if (ids.length === 0) {
                    toast('Nenhum ID numérico encontrado no arquivo.', 'error');
                  } else {
                    setUnifiedIds(ids.join(', '));
                    toast(
                      `${ids.length} ID(s) carregado(s)! Clique em "1. Consultar via API (Prévia)" para conferir.`,
                      'success'
                    );
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            rows={3}
            value={unifiedIds}
            onChange={(e) => setUnifiedIds(e.target.value)}
            placeholder="Cole 1 ou vários IDs de pedidos de qualquer loja Appmax (ex: 137871562, 136732386, 137604157...)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={unifiedPushTracking}
                  onChange={(e) => setUnifiedPushTracking(e.target.checked)}
                  className="rounded border-slate-500"
                />
                <span>Gravar rastreio direto na Appmax via API</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={unifiedSendEmail}
                  onChange={(e) => setUnifiedSendEmail(e.target.checked)}
                  className="rounded border-slate-500"
                />
                <span>Enviar e-mail c/ link ao cliente (quando criar novo rastreio)</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={unifiedBusy}
                onClick={() => handleUnifiedLookup(true)}
                className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-500 bg-slate-800 hover:bg-slate-700 text-white px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <DownloadCloud className="w-4 h-4 text-sky-400" />
                {unifiedBusy ? 'Consultando API...' : '1. Consultar via API (Prévia)'}
              </button>
              <button
                type="button"
                disabled={unifiedBusy}
                onClick={() => handleUnifiedLookup(false)}
                className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-4 text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${unifiedBusy ? 'animate-spin' : ''}`} />
                2. Gerar / Vincular &amp; Enviar p/ Appmax API
              </button>
            </div>
          </div>

          {unifiedResults.length > 0 && (
            <div className="rounded-xl bg-white text-slate-900 divide-y divide-slate-100 overflow-hidden max-h-96 overflow-y-auto">
              {unifiedResults.map((r) => (
                <div key={r.orderId} className="px-3.5 py-2.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-slate-900">#{r.orderId}</span>
                      {r.matchedStoreLabel && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
                          Loja: {r.matchedStoreLabel}
                        </span>
                      )}
                    </div>

                    {r.ok && r.preview ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-800">
                          Status Appmax: {r.preview.status}
                        </span>
                        {r.preview.alreadyImported && r.preview.existingTrackingCode ? (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800">
                            Rastreio encontrado ({r.preview.matchReason || 'Painel'}):{' '}
                            {r.preview.existingTrackingCode}
                            {r.preview.appmaxSyncStatus === 'SYNCED' ? ' • Já na Appmax' : ''}
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">
                            Novo rastreio será gerado
                          </span>
                        )}
                      </div>
                    ) : r.ok ? (
                      <span className="text-emerald-700 font-bold">
                        {r.trackingCode} •{' '}
                        {r.linkedExisting ? 'Vinculado do painel/Shopify' : r.created ? 'Novo criado' : 'OK'} •{' '}
                        {r.appmaxSynced
                          ? 'Gravado na Appmax via API ✓'
                          : r.error
                            ? `Erro Appmax: ${r.error}`
                            : 'Salvo no painel'}
                        {r.emailSent ? ' • E-mail enviado ✓' : ''}
                      </span>
                    ) : (
                      <span className="text-rose-600 font-medium">{r.error}</span>
                    )}
                  </div>

                  {r.ok && r.preview && (
                    <div className="text-[11px] text-slate-600 pl-2 border-l-2 border-emerald-400 space-y-0.5">
                      <p>
                        <strong>{r.preview.customerName}</strong> ({r.preview.customerEmail}
                        {r.preview.customerDocument ? ` • Doc: ${r.preview.customerDocument}` : ''}
                        {r.preview.customerPhone ? ` • ${r.preview.customerPhone}` : ''})
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Appmax Account Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Plug className="w-4 h-4 text-slate-900" />
            <h2 className="font-bold text-base text-slate-900">
              {editingId ? 'Editar Conta Appmax' : 'Conectar Conta Appmax'}
            </h2>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nome Identificador
            </label>
            <input
              value={accountLabel}
              onChange={(e) => setAccountLabel(e.target.value)}
              placeholder="Ex: Appmax Principal"
              className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Client ID *
            </label>
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="c65dcb177ec24bfa..."
              required
              className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Client Secret {editingId ? '(deixe em branco p/ manter)' : '*'}
            </label>
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={editingId ? '••••••••' : 'Cni86iP0pjUGxxX7...'}
              required={!editingId}
              className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              External ID (Appmax)
            </label>
            <input
              value={externalId}
              onChange={(e) => setExternalId(e.target.value)}
              placeholder="747d3bf6-0fce-4ff9-..."
              className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Webhook Secret (HMAC-SHA256 — Opcional)
            </label>
            <input
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder="Secret criado no Webhook da Appmax"
              className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              País Padrão (fallback)
            </label>
            <select
              value={defaultCountry}
              onChange={(e) => setDefaultCountry(e.target.value as CountryCode)}
              className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
            >
              {COUNTRY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.namePt} ({c.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Modelo de Frete Padrão
            </label>
            <select
              value={defaultShippingModelId}
              onChange={(e) => setDefaultShippingModelId(e.target.value)}
              className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
            >
              {shippingModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.namePt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Produto Padrão no Rastreio
            </label>
            <select
              value={defaultProductId}
              onChange={(e) => {
                setDefaultProductId(e.target.value);
                const p = products.find((x) => x.id === e.target.value);
                if (p) setDefaultVariantLabel(p.variants[0] || '');
              }}
              className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="">Usar produto do pedido da Appmax</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameEs}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 font-semibold text-blue-900 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSendEmail}
              onChange={(e) => setAutoSendEmail(e.target.checked)}
              className="rounded border-blue-400"
            />
            <Mail className="w-3.5 h-3.5 text-blue-700" />
            <span>Enviar e-mail com código + link de rastreio direto ao cliente</span>
          </label>

          <label className="inline-flex items-center gap-2 font-semibold text-emerald-900 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPushTracking}
              onChange={(e) => setAutoPushTracking(e.target.checked)}
              className="rounded border-emerald-500"
            />
            <Send className="w-3.5 h-3.5 text-emerald-700" />
            <span>Enviar código de rastreio direto para a Appmax API</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={defaultPartnerHandoff}
              onChange={(e) => setDefaultPartnerHandoff(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Parceira +24h</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={defaultAbsentRetry}
              onChange={(e) => setDefaultAbsentRetry(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>3 Tentativas +5d</span>
          </label>

          <select
            value={environment}
            onChange={(e) =>
              setEnvironment(e.target.value === 'sandbox' ? 'sandbox' : 'production')
            }
            className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs"
          >
            <option value="production">Ambiente: Produção</option>
            <option value="sandbox">Ambiente: Sandbox</option>
          </select>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="h-10 inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-5 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving
              ? 'Salvando...'
              : editingId
                ? 'Salvar Alterações Appmax'
                : 'Salvar Credenciais Appmax'}
          </button>
        </div>
      </form>

      {/* Connected Appmax Accounts */}
      <div className="space-y-4">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Carregando integrações Appmax...
          </div>
        ) : accounts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Nenhuma conta Appmax conectada ainda. Preencha seu <strong>Client ID</strong>, <strong>Secret</strong> e <strong>External ID</strong> acima para começar.
          </div>
        ) : (
          accounts.map((acc) => {
            const webhookUrl = `${originUrl}/api/webhooks/appmax/${acc.id}`;
            const globalWebhookUrl = `${originUrl}/api/webhooks/appmax`;
            const results = importResults[acc.id] || [];

            return (
              <div
                key={acc.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900">{acc.accountLabel}</h3>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                        {acc.environment === 'sandbox' ? 'Sandbox' : 'Produção'}
                      </span>
                      {acc.autoSendEmail && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                          E-mail Automático ON
                        </span>
                      )}
                      {acc.autoPushTracking && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          Envia Rastreio p/ Appmax ON
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-mono text-slate-500 mt-1">
                      Client ID: {acc.clientId}
                      {acc.externalId ? ` • External ID: ${acc.externalId}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === acc.id}
                      onClick={() => handleTest(acc)}
                      className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                      {busyId === acc.id ? 'Testando...' : 'Testar Token OAuth2'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(acc)}
                      className="h-8 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(acc)}
                      className="h-8 inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Webhook URL Box */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                  <p className="text-xs font-bold text-slate-800">
                    URL do Webhook para colar na Appmax (evento <code className="font-mono bg-white px-1 rounded">OrderPaid</code> ou <code className="font-mono bg-white px-1 rounded">order_approved</code>):
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      readOnly
                      value={webhookUrl}
                      className="flex-1 h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(webhookUrl, 'Webhook URL')}
                      className="h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 text-xs font-semibold cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar URL
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Alternativa para App Store (usa <code className="font-mono">external_id</code> automaticamente):{' '}
                    <code className="font-mono text-slate-700">{globalWebhookUrl}</code>
                  </p>
                </div>

                {/* Pull Order(s) Directly by Appmax ID or CSV */}
                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <DownloadCloud className="w-4 h-4 text-blue-700" />
                      <span className="text-xs font-bold text-slate-900">
                        Puxar Pedido(s) Direto da API Appmax por ID ou CSV (<code className="font-mono">GET /v1/orders/&#123;id&#125;</code>)
                      </span>
                    </div>
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Carregar CSV da Appmax
                      <input
                        type="file"
                        accept=".csv,.txt,text/csv,text/plain"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const text = await file.text();
                          const ids = Array.from(
                            new Set(
                              text
                                .split(/[\s,;|\n"']+/)
                                .map((x) => x.trim().replace(/^#/, ''))
                                .filter((x) => /^\d{5,15}$/.test(x))
                            )
                          );
                          if (ids.length === 0) {
                            toast('Nenhum ID de pedido encontrado neste arquivo.', 'error');
                          } else {
                            setOrderIdsByAccount((prev) => ({
                              ...prev,
                              [acc.id]: ids.join(', ')
                            }));
                            toast(
                              `${ids.length} ID(s) carregado(s) do CSV! Clique em "Buscar, Gerar & Enviar".`,
                              'success'
                            );
                          }
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      rows={2}
                      value={orderIdsByAccount[acc.id] || ''}
                      onChange={(e) =>
                        setOrderIdsByAccount((prev) => ({ ...prev, [acc.id]: e.target.value }))
                      }
                      placeholder='Cole IDs ou o conteúdo do CSV da Appmax (ex: "ID do Pedido","Código de Rastreamento" 137604157 137599313...)'
                      className="flex-1 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-mono"
                    />
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() => handleImportByIds(acc, true)}
                        className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-700 bg-white hover:bg-blue-50 text-blue-800 px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <DownloadCloud className="w-3.5 h-3.5" />
                        1. Consultar Prévia (Sem Enviar)
                      </button>
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() => handleImportByIds(acc, false)}
                        className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busyId === acc.id ? 'animate-spin' : ''}`} />
                        2. Confirmar, Gerar & Enviar
                      </button>
                    </div>
                  </div>

                  {results.length > 0 && (
                    <div className="bg-white rounded-lg border border-blue-100 divide-y divide-slate-100 text-xs">
                      {results.map((r) => (
                        <div key={r.orderId} className="px-3 py-2.5 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-slate-900">#{r.orderId}</span>
                            {r.ok && r.preview ? (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800">
                                Status Appmax: {r.preview.status}
                                {r.preview.alreadyImported && r.preview.existingTrackingCode
                                  ? ` • Já no painel: ${r.preview.existingTrackingCode}`
                                  : ' • Pronto para importar'}
                              </span>
                            ) : r.ok ? (
                              <span className="text-emerald-700 font-medium">
                                {r.trackingCode} • {r.created ? 'Criado' : 'Já existia'} •{' '}
                                {r.emailSent ? 'E-mail enviado' : 'Sem e-mail'} •{' '}
                                {r.appmaxSynced
                                  ? 'Appmax atualizada'
                                  : r.error
                                    ? `Aviso Appmax: ${r.error}`
                                    : 'Pendente Appmax'}
                              </span>
                            ) : (
                              <span className="text-rose-600">{r.error}</span>
                            )}
                          </div>

                          {r.ok && r.preview && (
                            <div className="text-[11px] text-slate-600 space-y-0.5 pl-1 border-l-2 border-blue-200">
                              <p>
                                <strong>{r.preview.customerName}</strong> ({r.preview.customerEmail}
                                {r.preview.customerPhone ? ` • ${r.preview.customerPhone}` : ''}
                                {r.preview.customerDocument ? ` • Doc: ${r.preview.customerDocument}` : ''})
                              </p>
                              <p>
                                [{r.preview.countryCode}] {r.preview.addressSummary}
                              </p>
                              <p className="text-slate-500">Produto(s): {r.preview.productsSummary}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
