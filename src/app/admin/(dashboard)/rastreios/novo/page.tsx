'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Wand2,
  Plus,
  Trash2,
  CheckCircle2,
  Copy,
  MessageSquare,
  ExternalLink,
  ArrowRight,
  Package
} from 'lucide-react';
import { CountryCode, PortalSettings, Product, Shipment, ShippingModel } from '@/lib/types';
import { COUNTRIES, COUNTRY_LIST } from '@/lib/constants/countries';
import { renderCustomerMessageEs } from '@/lib/utils/privacy';
import { calculateEstimatedDelivery, formatDateTimePt } from '@/lib/utils/dates';
import { useToast } from '@/components/ui/ToastProvider';
import { useAdminStore } from '@/components/admin/AdminStoreContext';

interface OrderItemDraft {
  productId: string;
  variantLabel: string;
  quantity: number;
}

export default function NovoRastreioPage() {
  const { toast } = useToast();
  const { selectedStoreId, selectedStore, loadingStores } = useAdminStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [shippingModels, setShippingModels] = useState<ShippingModel[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [countryCode, setCountryCode] = useState<CountryCode>('MX');
  const [trackingCode, setTrackingCode] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [shippingModelId, setShippingModelId] = useState('sla-express-24-48');
  const [autoProgression, setAutoProgression] = useState(true);
  const [partnerHandoffEnabled, setPartnerHandoffEnabled] = useState(false);
  const [absentRetryEnabled, setAbsentRetryEnabled] = useState(false);
  const [internalNotes, setInternalNotes] = useState('');
  const [items, setItems] = useState<OrderItemDraft[]>([
    { productId: '', variantLabel: '', quantity: 1 }
  ]);

  // Success Created State
  const [createdShipment, setCreatedShipment] = useState<Shipment | null>(null);
  const [portalSettings, setPortalSettings] = useState<PortalSettings | null>(null);

  const generateCodeForCountry = async (cCode: CountryCode) => {
    try {
      const res = await fetch(`/api/admin/shipments/generate-code?country=${cCode}`);
      const data = await res.json();
      if (data.code) setTrackingCode(data.code);
    } catch {
      setTrackingCode(COUNTRIES[cCode].generateCode());
    }
  };

  useEffect(() => {
    if (loadingStores) return;
    (async () => {
      try {
        const initCountry: CountryCode = selectedStore?.defaultCountry || 'MX';
        setCountryCode(initCountry);
        const prodQuery =
          selectedStoreId && selectedStoreId !== 'ALL'
            ? `/api/admin/products?active=1&shopifyStoreId=${encodeURIComponent(selectedStoreId)}`
            : '/api/admin/products?active=1';

        const [prodRes, smRes, codeRes] = await Promise.all([
          fetch(prodQuery),
          fetch('/api/admin/shipping-models'),
          fetch(`/api/admin/shipments/generate-code?country=${initCountry}`)
        ]);
        const prodData = await prodRes.json();
        const smData = await smRes.json();
        const codeData = await codeRes.json();

        let loadedProds: Product[] = prodData.products || [];
        if (loadedProds.length === 0 && selectedStoreId !== 'ALL') {
          const fallbackRes = await fetch('/api/admin/products?active=1');
          const fallbackData = await fallbackRes.json();
          loadedProds = fallbackData.products || [];
        }
        setProducts(loadedProds);
        const activeSms: ShippingModel[] = (smData.models || []).filter(
          (m: ShippingModel) => m.isActive
        );
        setShippingModels(activeSms);
        if (activeSms[0]) {
          setShippingModelId(activeSms[0].id);
          setPartnerHandoffEnabled(Boolean(activeSms[0].partnerHandoffDefault));
          setAbsentRetryEnabled(Boolean(activeSms[0].absentRetryDefault));
        }
        if (codeData.code) setTrackingCode(codeData.code);
        if (loadedProds[0]) {
          setItems([
            {
              productId: loadedProds[0].id,
              variantLabel: loadedProds[0].variants[0] || '',
              quantity: 1
            }
          ]);
        }
      } finally {
        setLoadingInit(false);
      }
    })();
  }, [loadingStores, selectedStore, selectedStoreId]);

  const handleCountrySelect = (newCountry: CountryCode) => {
    setCountryCode(newCountry);
    generateCodeForCountry(newCountry);
  };

  const handleAddItem = () => {
    const first = products[0];
    setItems((prev) => [
      ...prev,
      {
        productId: first?.id || '',
        variantLabel: first?.variants[0] || '',
        quantity: 1
      }
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleProductChange = (index: number, newProdId: string) => {
    const prod = products.find((p) => p.id === newProdId);
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? { ...item, productId: newProdId, variantLabel: prod?.variants[0] || '' }
          : item
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/shipments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode,
          trackingCode,
          customerName,
          customerEmail,
          customerPhone,
          addressLine1,
          addressLine2,
          neighborhood,
          city,
          state,
          postalCode,
          shippingModelId,
          autoProgression,
          partnerHandoffEnabled,
          absentRetryEnabled,
          internalNotes,
          items
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao criar rastreio.', 'error');
        setSubmitting(false);
        return;
      }

      setCreatedShipment(data.shipment);
      setPortalSettings(data.settings);
      toast(`Rastreio ${data.shipment.trackingCode} criado com sucesso!`, 'success');
    } catch {
      toast('Falha de rede ao salvar rastreio.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForAnother = () => {
    setCreatedShipment(null);
    setCustomerName('');
    setCustomerEmail('');
    setCustomerPhone('');
    setAddressLine1('');
    setAddressLine2('');
    setNeighborhood('');
    setCity('');
    setState('');
    setPostalCode('');
    setInternalNotes('');
    generateCodeForCountry(countryCode);
  };

  if (createdShipment && portalSettings) {
    const base = portalSettings.publicBaseUrl?.trim() || window.location.origin;
    const directLink = `${base.replace(/\/$/, '')}/track/${createdShipment.trackingCode}`;
    const prodSummary = (createdShipment.items || [])
      .map((i) => `${i.quantity}x ${i.productNameEsSnapshot}`)
      .join(', ');
    const spanishMessage = renderCustomerMessageEs(portalSettings.messageTemplateEs, {
      nombre: createdShipment.customerName.split(' ')[0] || createdShipment.customerName,
      producto: prodSummary,
      codigo: createdShipment.trackingCode,
      link: directLink,
      plazo: createdShipment.shippingModel?.nameEs || 'Envío Express',
      marca: portalSettings.brandName
    });

    const whatsappDirectCustomer = createdShipment.customerPhone
      ? `https://wa.me/${createdShipment.customerPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
          spanishMessage
        )}`
      : null;

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Rastreio Gerado & Ativo
              </span>
              <h1 className="text-2xl font-extrabold text-slate-900 font-mono">
                {COUNTRIES[createdShipment.countryCode].flag} {createdShipment.trackingCode}
              </h1>
            </div>
          </div>

          {/* Direct Link Box */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Link Direto de Rastreio do Cliente
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={directLink}
                className="flex-1 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 font-mono text-sm text-slate-800"
              />
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(directLink);
                  toast('Link copiado!', 'success');
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-4 py-2.5 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Copiar Link
              </button>
              <Link
                href={`/track/${createdShipment.trackingCode}`}
                target="_blank"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-sm px-4 py-2.5"
              >
                Abrir
                <ExternalLink className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Ready Spanish Message */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Mensagem Pronta em Espanhol (WhatsApp / E-mail)
            </label>
            <textarea
              readOnly
              rows={6}
              value={spanishMessage}
              className="w-full rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-800 leading-relaxed"
            />
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(spanishMessage);
                  toast('Mensagem em Espanhol copiada!', 'success');
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm px-4 py-2.5 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                Copiar Mensagem (Espanhol)
              </button>

              {whatsappDirectCustomer && (
                <a
                  href={whatsappDirectCustomer}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold text-sm px-4 py-2.5"
                >
                  Enviar Direto no WhatsApp do Cliente
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={resetForAnother}
              className="rounded-xl border border-slate-200 hover:bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              + Criar Outro Rastreio
            </button>
            <Link
              href={`/admin/rastreios/${createdShipment.id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm px-5 py-2.5"
            >
              Gerenciar Linha do Tempo deste Pedido
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentCountry = COUNTRIES[countryCode];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Criar Novo Rastreio
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Selecione o país de destino, gere ou digite o código e vincule os produtos comprados pelo cliente.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Country & Tracking Code */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-5">
          <h2 className="font-bold text-base text-slate-900">
            1. País de Destino & Código de Rastreio
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {COUNTRY_LIST.map((c) => {
              const selected = c.code === countryCode;
              return (
                <button
                  type="button"
                  key={c.code}
                  onClick={() => handleCountrySelect(c.code)}
                  className={`flex flex-col items-start p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono text-xs font-bold bg-slate-200/80 text-slate-800 px-1.5 py-0.5 rounded">
                    {c.code}
                  </span>
                  <span className="font-semibold text-sm text-slate-900 mt-1.5">{c.namePt}</span>
                  <span className="text-[11px] font-mono text-slate-500">Ex: {c.exampleCode}</span>
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              Código de Rastreio ({currentCountry.patternDescriptionPt} ou Digitação Livre)
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={trackingCode}
                onChange={(e) => setTrackingCode(e.target.value.toUpperCase())}
                required
                placeholder={`Ex: ${currentCountry.exampleCode}`}
                className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 font-mono text-base font-bold tracking-wider uppercase focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => generateCodeForCountry(countryCode)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm px-4 py-2.5 cursor-pointer"
              >
                <Wand2 className="w-4 h-4" />
                Gerar Código Automático ({countryCode})
              </button>
            </div>
          </div>
        </section>

        {/* 2. Customer & Address */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4">
          <h2 className="font-bold text-base text-slate-900">
            2. Dados do Destinatário & Endereço ({currentCountry.code} — {currentCountry.namePt})
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome Completo *
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                placeholder="Ex: Juan Carlos Pérez"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                E-mail do Cliente *
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                required
                placeholder="cliente@gmail.com"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                WhatsApp / Telefone (com DDI)
              </label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Ex: +525512345678"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rua e Número (Dirección) *
              </label>
              <input
                type="text"
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                required
                placeholder="Ex: Av. Insurgentes Sur 1425"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Complemento (Depto / Piso / Casa)
              </label>
              <input
                type="text"
                value={addressLine2}
                onChange={(e) => setAddressLine2(e.target.value)}
                placeholder="Ex: Depto 402"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {currentCountry.labelsPt.neighborhood} *
              </label>
              <input
                type="text"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                required
                placeholder="Ex: Palermo / Providencia"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {currentCountry.labelsPt.city} *
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
                placeholder="Ex: Santiago / Bogotá"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {currentCountry.labelsPt.state} *
              </label>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                required
                placeholder="Ex: CDMX / CABA / Antioquia"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {currentCountry.labelsPt.postalCode}
              </label>
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </section>

        {/* 3. Product Selection */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-base text-slate-900">
                3. Produto(s) do Pedido
              </h2>
              <p className="text-xs text-slate-500">
                Selecione o(s) produto(s) do seu catálogo que serão exibidos na página de rastreio.
              </p>
            </div>
            <Link
              href="/admin/produtos"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              + Cadastrar Novo Produto
            </Link>
          </div>

          {products.length === 0 && !loadingInit ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
              Você ainda não tem produtos ativos cadastrados.{' '}
              <Link href="/admin/produtos" className="font-bold underline">
                Clique aqui para criar um produto primeiro.
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item, idx) => {
                const selectedProd = products.find((p) => p.id === item.productId);
                return (
                  <div
                    key={idx}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      {selectedProd?.imageUrl ? (
                        <img
                          src={selectedProd.imageUrl}
                          alt={selectedProd.nameEs}
                          className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                          <Package className="w-5 h-5" />
                        </div>
                      )}

                      <div className="flex-1">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                          Produto
                        </label>
                        <select
                          value={item.productId}
                          onChange={(e) => handleProductChange(idx, e.target.value)}
                          required
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nameEs} {p.internalNamePt ? `(${p.internalNamePt})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="sm:w-52">
                      <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                        Variação (Cor / Tam / Kit)
                      </label>
                      <input
                        type="text"
                        list={`variants-list-${idx}`}
                        value={item.variantLabel}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, variantLabel: e.target.value } : it
                            )
                          )
                        }
                        placeholder="Ex: Negro - Talla 40"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                      />
                      {selectedProd && selectedProd.variants.length > 0 && (
                        <datalist id={`variants-list-${idx}`}>
                          {selectedProd.variants.map((v) => (
                            <option key={v} value={v} />
                          ))}
                        </datalist>
                      )}
                    </div>

                    <div className="sm:w-24">
                      <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                        Qtd.
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, quantity: Number(e.target.value) || 1 } : it
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold"
                      />
                    </div>

                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="self-end sm:self-center p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Adicionar outro produto ao mesmo pacote
              </button>
            </div>
          )}
        </section>

        {/* 4. Shipping Model, Contingency Rules & Live Deadline Math */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4">
          <h2 className="font-bold text-base text-slate-900">
            4. Modelo de Frete (SLA), Regras de Rota & Cálculo Automático de Prazo
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {shippingModels.map((sm) => {
              const active = sm.id === shippingModelId;
              return (
                <button
                  type="button"
                  key={sm.id}
                  onClick={() => {
                    setShippingModelId(sm.id);
                    setPartnerHandoffEnabled(Boolean(sm.partnerHandoffDefault));
                    setAbsentRetryEnabled(Boolean(sm.absentRetryDefault));
                  }}
                  className={`p-4 rounded-lg border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-slate-900">{sm.namePt}</span>
                    {sm.isExpress && (
                      <span className="text-[10px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded">
                        EXPRESS
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Cliente vê: <em>{sm.nameEs}</em>
                  </p>
                </button>
              );
            })}
          </div>

          {/* Per-Order Contingency Switches */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-start gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={partnerHandoffEnabled}
                onChange={(e) => setPartnerHandoffEnabled(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <div className="text-xs space-y-0.5">
                <span className="font-semibold text-slate-900 block">
                  Transferência p/ Transportadora Parceira (+24 horas)
                </span>
                <span className="text-slate-500 block leading-relaxed">
                  A caminho da agência local, registra conexão com transportadora parceira e soma automaticamente <strong>+24h</strong> ao prazo final.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={absentRetryEnabled}
                onChange={(e) => setAbsentRetryEnabled(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <div className="text-xs space-y-0.5">
                <span className="font-semibold text-slate-900 block">
                  Destinatário Ausente & 3 Tentativas (+5 dias úteis)
                </span>
                <span className="text-slate-500 block leading-relaxed">
                  Ao sair p/ entrega, informa que ninguém atendeu e voltou p/ agência local, agenda tentativas em <strong>+24h</strong> e <strong>+48h</strong> (informando o dia ao cliente) e soma <strong>+5 dias úteis</strong>.
                </span>
              </div>
            </label>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={autoProgression}
              onChange={(e) => setAutoProgression(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <div className="text-xs space-y-0.5">
              <span className="font-semibold text-slate-900 block">
                Executar cronograma automático de movimentações
              </span>
              <span className="text-slate-500 block leading-relaxed">
                Publica automaticamente as etapas no horário calculado a partir da hora exata deste pedido.
              </span>
            </div>
          </label>

          {/* Live Automatic Deadline Math Preview */}
          {(() => {
            const selectedModel = shippingModels.find((m) => m.id === shippingModelId) || {
              unit: 'hours' as const,
              minValue: 24,
              maxValue: 48,
              namePt: 'Express 24 a 48 horas'
            };
            const nowStr = new Date().toISOString();
            const calc = calculateEstimatedDelivery(nowStr, selectedModel, {
              partnerHandoffEnabled,
              absentRetryEnabled
            });
            return (
              <div className="rounded-lg bg-slate-900 text-white p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <span className="font-semibold uppercase tracking-wider text-[11px] text-slate-300">
                    Resumo da Previsão Somada Automaticamente
                  </span>
                  <span className="font-mono text-slate-300">
                    Hora base do pedido: {formatDateTimePt(nowStr)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                  <span className="bg-white/10 px-2 py-0.5 rounded">
                    Prazo base: {selectedModel.namePt}
                  </span>
                  {partnerHandoffEnabled && (
                    <span className="bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 px-2 py-0.5 rounded font-medium">
                      + 24 horas (Transportadora Parceira)
                    </span>
                  )}
                  {absentRetryEnabled && (
                    <span className="bg-amber-500/30 text-amber-200 border border-amber-400/30 px-2 py-0.5 rounded font-medium">
                      + 5 dias úteis (3 Tentativas: Saída, +24h e +48h)
                    </span>
                  )}
                </div>
                <p className="text-sm font-semibold text-white pt-0.5">
                  Janela de entrega calculada p/ o cliente:{' '}
                  <span className="font-mono text-emerald-300">
                    {formatDateTimePt(calc.estimatedMin, countryCode)} até{' '}
                    {formatDateTimePt(calc.estimatedMax, countryCode)}
                  </span>{' '}
                  <span className="text-[11px] font-normal text-slate-400">
                    (fuso {countryCode})
                  </span>
                </p>
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Anotações Internas (Visível apenas no Admin)
            </label>
            <input
              type="text"
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              placeholder="Ex: Entregador local / observação interna"
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-slate-900"
            />
          </div>
        </section>

        <div className="flex justify-end gap-3">
          <Link
            href="/admin"
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </Link>
          <button
            type="submit"
            disabled={submitting || products.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm px-6 py-3 shadow-md cursor-pointer disabled:opacity-50"
          >
            <span>{submitting ? 'Gerando Rastreio...' : 'Criar Rastreio e Gerar Link'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
