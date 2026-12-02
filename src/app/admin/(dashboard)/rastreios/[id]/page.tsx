'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Copy,
  MessageSquare,
  ExternalLink,
  Send,
  Play,
  XCircle,
  Trash2,
  Edit3,
  PlusCircle,
  MapPin,
  Clock,
  Save,
  Sparkles,
  Check,
  Mail
} from 'lucide-react';
import { PortalSettings, Shipment, ShipmentStatus, TrackingEvent } from '@/lib/types';
import { COUNTRIES } from '@/lib/constants/countries';
import {
  ALL_STATUSES,
  buildStatusTemplateEs,
  STATUS_METADATA
} from '@/lib/constants/statuses';
import {
  formatDateTimeEs,
  formatDateTimePt,
  toCountryDatetimeLocalValue
} from '@/lib/utils/dates';
import { renderCustomerMessageEs } from '@/lib/utils/privacy';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

export default function AdminShipmentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();

  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [settings, setSettings] = useState<PortalSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingEvent, setSavingEvent] = useState(false);
  const [approvingShopify, setApprovingShopify] = useState(false);

  // New Event Form State
  const [statusCode, setStatusCode] = useState<ShipmentStatus>('IN_TRANSIT');
  const [titleEs, setTitleEs] = useState('');
  const [descriptionEs, setDescriptionEs] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [occurredAtLocal, setOccurredAtLocal] = useState('');

  // Editing Existing Event Modal/Inline State
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editTitleEs, setEditTitleEs] = useState('');
  const [editDescEs, setEditDescEs] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editOccurredLocal, setEditOccurredLocal] = useState('');

  // Editable Notes & Customer Summary
  const [internalNotes, setInternalNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const applyTemplateForStatus = useCallback(
    (targetStatus: ShipmentStatus, targetShip: Shipment) => {
      const tpl = buildStatusTemplateEs(targetStatus, {
        countryCode: targetShip.countryCode,
        city: targetShip.city,
        state: targetShip.state,
        neighborhood: targetShip.neighborhood
      });
      setStatusCode(targetStatus);
      setTitleEs(tpl.titleEs);
      setDescriptionEs(tpl.descriptionEs);
      setLocationLabel(tpl.locationLabel);
      setOccurredAtLocal(
        toCountryDatetimeLocalValue(new Date().toISOString(), targetShip.countryCode)
      );
    },
    []
  );

  const loadShipment = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/shipments/${params.id}`);
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Pedido não encontrado.', 'error');
        router.push('/admin');
        return;
      }
      const s: Shipment = data.shipment;
      setShipment(s);
      setSettings(data.settings);
      setInternalNotes(s.internalNotes || '');

      const suggestedNext =
        STATUS_METADATA[s.currentStatus]?.nextLogicalStatus || 'OUT_FOR_DELIVERY';
      applyTemplateForStatus(suggestedNext, s);
    } finally {
      setLoading(false);
    }
  }, [params.id, router, toast, applyTemplateForStatus]);

  useEffect(() => {
    loadShipment();
  }, [loadShipment]);

  if (loading || !shipment || !settings) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Carregando detalhes do pedido e fuso horário local...
      </div>
    );
  }

  const country = COUNTRIES[shipment.countryCode] || COUNTRIES.MX;
  const base = settings.publicBaseUrl?.trim() || window.location.origin;
  const directLink = `${base.replace(/\/$/, '')}/track/${shipment.trackingCode}`;

  const handleCopyMessageEs = async () => {
    const prodNames =
      shipment.items?.map((i) => `${i.quantity}x ${i.productNameEsSnapshot}`).join(', ') ||
      'tu pedido';
    const msg = renderCustomerMessageEs(settings.messageTemplateEs, {
      nombre: shipment.customerName.split(' ')[0] || shipment.customerName,
      producto: prodNames,
      codigo: shipment.trackingCode,
      link: directLink,
      plazo: shipment.shippingModel?.nameEs || 'Envío Express',
      marca: settings.brandName
    });
    await navigator.clipboard.writeText(msg);
    toast('Mensagem pronta em Espanhol copiada!', 'success');
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEvent(true);
    try {
      const res = await fetch(`/api/admin/shipments/${shipment.id}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          statusCode,
          titleEs,
          descriptionEs,
          locationLabel,
          occurredAtLocal
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Erro ao publicar atualização.', 'error');
      } else {
        setShipment(data.shipment);
        const nextSt =
          STATUS_METADATA[data.shipment.currentStatus as ShipmentStatus]?.nextLogicalStatus ||
          'DELIVERED';
        applyTemplateForStatus(nextSt, data.shipment);
        toast('Atualização publicada na página de rastreio do cliente!', 'success');
      }
    } finally {
      setSavingEvent(false);
    }
  };

  const startEditingEvent = (ev: TrackingEvent) => {
    setEditingEventId(ev.id);
    setEditTitleEs(ev.titleEs);
    setEditDescEs(ev.descriptionEs);
    setEditLocation(ev.locationLabel);
    setEditOccurredLocal(toCountryDatetimeLocalValue(ev.occurredAt, shipment.countryCode));
  };

  const handleSaveEditedEvent = async (eventId: string) => {
    const res = await fetch(`/api/admin/shipments/${shipment.id}/events/${eventId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleEs: editTitleEs,
        descriptionEs: editDescEs,
        locationLabel: editLocation,
        occurredAtLocal: editOccurredLocal
      })
    });
    const data = await res.json();
    if (res.ok) {
      setShipment(data.shipment);
      setEditingEventId(null);
      toast('Evento atualizado!', 'success');
    } else {
      toast(data.error || 'Erro ao editar evento.', 'error');
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (!confirm('Deseja excluir este evento do histórico do cliente?')) return;
    const res = await fetch(`/api/admin/shipments/${shipment.id}/events/${eventId}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (res.ok) {
      setShipment(data.shipment);
      toast('Evento removido.', 'info');
    }
  };

  const handleApproveShopify = async () => {
    setApprovingShopify(true);
    try {
      const res = await fetch(`/api/admin/shipments/${shipment.id}/approve-shopify`, {
        method: 'POST'
      });
      const data = await res.json();
      if (res.ok) {
        setShipment(data.shipment);
        toast(
          `Rastreio enviado para a Shopify (${data.mode}) e cronograma híbrido iniciado!`,
          'success'
        );
      } else {
        toast(data.error || 'Erro ao sincronizar com Shopify.', 'error');
      }
    } finally {
      setApprovingShopify(false);
    }
  };

  const handleTriggerScheduledNow = async (schedId: string) => {
    const res = await fetch(`/api/admin/shipments/${shipment.id}/scheduled/${schedId}`, {
      method: 'POST'
    });
    const data = await res.json();
    if (res.ok) {
      setShipment(data.shipment);
      toast('Etapa agendada publicada agora!', 'success');
    }
  };

  const handleCancelScheduled = async (schedId: string) => {
    const res = await fetch(`/api/admin/shipments/${shipment.id}/scheduled/${schedId}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (res.ok) {
      setShipment(data.shipment);
      toast('Etapa automática cancelada.', 'info');
    }
  };

  const handleToggleAutoProgression = async () => {
    const nextVal = !shipment.autoProgression;
    const res = await fetch(`/api/admin/shipments/${shipment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoProgression: nextVal })
    });
    const data = await res.json();
    if (res.ok) {
      setShipment(data.shipment);
      toast(
        nextVal ? 'Cronograma automático reativado!' : 'Cronograma automático pausado.',
        'info'
      );
    }
  };

  const handleToggleContingencyFlag = async (
    field: 'partnerHandoffEnabled' | 'absentRetryEnabled'
  ) => {
    const nextVal = !shipment[field];
    const res = await fetch(`/api/admin/shipments/${shipment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: nextVal })
    });
    const data = await res.json();
    if (res.ok) {
      setShipment(data.shipment);
      toast(
        nextVal
          ? 'Regra ativada! O prazo total e a fila automática foram recalculados.'
          : 'Regra desativada e prazo recalculado.',
        'success'
      );
    }
  };

  const handleTriggerContingencyNow = async (
    action: 'TRIGGER_PARTNER_HANDOFF' | 'TRIGGER_ABSENT_RETRY'
  ) => {
    const res = await fetch(`/api/admin/shipments/${shipment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    const data = await res.json();
    if (res.ok) {
      setShipment(data.shipment);
      toast(
        action === 'TRIGGER_PARTNER_HANDOFF'
          ? 'Transferência p/ transportadora parceira publicada (+24h somados ao prazo)!'
          : 'Destinatário ausente registrado! Retornou à agência local, somou +5 dias úteis e agendou tentativas em +24h e +48h!',
        'success'
      );
    }
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      const res = await fetch(`/api/admin/shipments/${shipment.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ internalNotes })
      });
      const data = await res.json();
      if (res.ok) {
        setShipment(data.shipment);
        toast('Notas internas salvas!', 'success');
      }
    } finally {
      setSavingNotes(false);
    }
  };

  const handleDeleteShipment = async () => {
    if (!confirm(`Tem certeza que deseja excluir o rastreio ${shipment.trackingCode}?`)) return;
    await fetch(`/api/admin/shipments/${shipment.id}`, { method: 'DELETE' });
    toast('Rastreio excluído.', 'info');
    router.push('/admin');
  };

  const pendingScheduled = (shipment.scheduledEvents || []).filter(
    (se) => se.state === 'PENDING'
  );

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar para todos os pedidos
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-xs font-bold bg-slate-200/80 text-slate-800 px-2 py-0.5 rounded">
              {country.code}
            </span>
            <h1 className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
              {shipment.trackingCode}
            </h1>
            <StatusBadge status={shipment.currentStatus} lang="pt" size="md" />
          </div>
          <p className="text-xs text-slate-500">
            Cliente: <strong className="text-slate-800">{shipment.customerName}</strong> •{' '}
            {shipment.neighborhood}, {shipment.city} ({shipment.state}) • Fuso:{' '}
            <strong>{country.timezone}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {shipment.shopifySyncStatus === 'PENDING_APPROVAL' && (
            <button
              onClick={handleApproveShopify}
              disabled={approvingShopify}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold px-4 py-2.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {approvingShopify ? 'Enviando...' : 'Aprovar & Enviar p/ Shopify'}
            </button>
          )}

          <button
            onClick={async () => {
              await navigator.clipboard.writeText(directLink);
              toast('Link copiado!', 'success');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 px-3.5 py-2.5 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            Copiar Link
          </button>

          <button
            onClick={async () => {
              const res = await fetch(`/api/admin/shipments/${shipment.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'SEND_CURRENT_STATUS_EMAIL' })
              });
              const data = await res.json();
              if (res.ok) {
                toast(`E-mail do status atual enviado para ${shipment.customerEmail}!`, 'success');
              } else {
                toast(data.error || 'Ative o Google Workspace em Configurações primeiro.', 'error');
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 px-3.5 py-2.5 cursor-pointer"
            title="Disparar agora o e-mail deste status via Google Workspace"
          >
            <Mail className="w-4 h-4" />
            Enviar E-mail
          </button>

          <button
            onClick={handleCopyMessageEs}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2.5 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            Copiar Msg Espanhol
          </button>

          <Link
            href={`/track/${shipment.trackingCode}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3.5 py-2.5"
          >
            Ver Página do Cliente
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Contingency Controls + Smart Status Updater + Hybrid Queue + History */}
        <div className="lg:col-span-2 space-y-6">
          {/* Operational Rules & Automatic Deadline Math Card */}
          <section className="bg-white rounded-lg border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-semibold text-sm text-slate-900">
                  Opções Ativas nesta Ordem & Cálculo Automático de Prazo
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hora base do pedido: <strong>{formatDateTimePt(shipment.createdAt, shipment.countryCode)}</strong> · Prazo final atual exibido ao cliente:{' '}
                  <strong className="text-slate-900 font-mono">
                    {formatDateTimeEs(shipment.estimatedMin, shipment.countryCode)} — {formatDateTimeEs(shipment.estimatedMax, shipment.countryCode)}
                  </strong>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Rule 1: Partner Carrier +24h */}
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      1. Transportadora Parceira (+24h)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleContingencyFlag('partnerHandoffEnabled')}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                        shipment.partnerHandoffEnabled
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-300 text-slate-600'
                      }`}
                    >
                      {shipment.partnerHandoffEnabled ? 'ATIVA (+24h)' : 'DESATIVADA'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    <strong>Como funciona:</strong> A caminho da agência de correios local, informa transferência para transportadora parceira regional e prolonga automaticamente o prazo de entrega em <strong>+24 horas</strong>.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleTriggerContingencyNow('TRIGGER_PARTNER_HANDOFF')}
                  className="h-8 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-semibold px-3 cursor-pointer text-center"
                >
                  Publicar Transferência p/ Parceira Agora (+24h)
                </button>
              </div>

              {/* Rule 2: Absent Recipient & 3 Attempts (+5 business days) */}
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      2. Ausente & 3 Tentativas (+5 dias úteis)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleContingencyFlag('absentRetryEnabled')}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                        shipment.absentRetryEnabled
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-300 text-slate-600'
                      }`}
                    >
                      {shipment.absentRetryEnabled ? 'ATIVA (+5d úteis)' : 'DESATIVADA'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    <strong>Como funciona:</strong> Ao sair p/ entrega, informa que ninguém estava em casa e voltou p/ agência local, agenda 2ª tentativa em <strong>+24h</strong> e 3ª em <strong>+48h</strong> (mostrando o dia exato ao cliente) e soma <strong>+5 dias úteis</strong> ao prazo.
                  </p>
                  {shipment.nextAttemptAt && (
                    <p className="text-[11px] font-semibold text-amber-800 pt-0.5">
                      Próxima tentativa agendada: {formatDateTimeEs(shipment.nextAttemptAt, shipment.countryCode)}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleTriggerContingencyNow('TRIGGER_ABSENT_RETRY')}
                  className="h-8 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-semibold px-3 cursor-pointer text-center"
                >
                  Registrar Ausente Agora & Agendar +24h / +48h
                </button>
              </div>
            </div>
          </section>

          {/* Smart 1-Click Status Templates + Editable Form */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-5">
            <div>
              <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-blue-600" />
                Nova Atualização Realista na Linha do Tempo
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Clique em um template abaixo para preencher automaticamente em Espanhol usando a cidade/bairro do cliente (<strong>{shipment.neighborhood}, {shipment.city}</strong>), e edite livremente se desejar.
              </p>
            </div>

            {/* Template Pills */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Templates em 1 Clique (Fluxo Normal + Imprevistos)
              </span>
              <div className="flex flex-wrap gap-2">
                {ALL_STATUSES.map((st) => {
                  const selected = statusCode === st.code;
                  return (
                    <button
                      type="button"
                      key={st.code}
                      onClick={() => applyTemplateForStatus(st.code, shipment)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                        selected
                          ? st.isException
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : st.isException
                            ? 'bg-amber-50/60 text-amber-900 border-amber-200 hover:bg-amber-100'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {st.shortPt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editable Event Form */}
            <form onSubmit={handleAddEvent} className="space-y-4 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Título exibido ao cliente (Espanhol) *
                  </label>
                  <input
                    type="text"
                    value={titleEs}
                    onChange={(e) => setTitleEs(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Data e Hora Local ({country.code} — {country.namePt}) *
                  </label>
                  <input
                    type="datetime-local"
                    value={occurredAtLocal}
                    onChange={(e) => setOccurredAtLocal(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Descrição detalhada / Observação do entregador (Espanhol) *
                </label>
                <textarea
                  rows={3}
                  value={descriptionEs}
                  onChange={(e) => setDescriptionEs(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Localização / Hub Exibido *
                  </label>
                  <input
                    type="text"
                    value={locationLabel}
                    onChange={(e) => setLocationLabel(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingEvent}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm px-5 py-2.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {savingEvent ? 'Publicando...' : 'Publicar Atualização'}
                </button>
              </div>
            </form>
          </section>

          {/* Hybrid Scheduled Queue Card */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                <div>
                  <h2 className="font-bold text-base text-slate-900">
                    Fila do Motor Híbrido (Etapas Iniciais Automáticas)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Após chegar na região do cliente, o sistema pausa automaticamente para seu controle manual com o entregador.
                  </p>
                </div>
              </div>

              <button
                onClick={handleToggleAutoProgression}
                className={`text-xs font-semibold px-3 py-1.5 rounded-md border cursor-pointer shrink-0 ${
                  shipment.autoProgression
                    ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {shipment.autoProgression ? 'Híbrido ativo (Pausar)' : 'Reativar híbrido'}
              </button>
            </div>

            {pendingScheduled.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-4 text-xs text-slate-600">
                Nenhuma etapa automática pendente no momento — o pedido está sob seu controle manual direto para as etapas de entrega.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingScheduled.map((se) => (
                  <div
                    key={se.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-indigo-50/40 border border-indigo-200/70"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={se.statusCode} lang="pt" />
                        <span className="text-xs font-mono font-semibold text-indigo-900 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Programado p/ {formatDateTimeEs(se.scheduledFor, shipment.countryCode)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-800">{se.titleEs}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleTriggerScheduledNow(se.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Executar Agora
                      </button>
                      <button
                        onClick={() => handleCancelScheduled(se.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Cancelar esta etapa automática"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Published Timeline History (Editable & Deletable) */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4">
            <h2 className="font-bold text-base text-slate-900">
              Histórico Já Publicado ao Cliente ({shipment.events?.length || 0})
            </h2>

            <div className="space-y-3">
              {(shipment.events || []).map((ev) => {
                const isEditing = editingEventId === ev.id;
                return (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={editTitleEs}
                            onChange={(e) => setEditTitleEs(e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold"
                          />
                          <input
                            type="datetime-local"
                            value={editOccurredLocal}
                            onChange={(e) => setEditOccurredLocal(e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={editDescEs}
                          onChange={(e) => setEditDescEs(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                        />
                        <input
                          type="text"
                          value={editLocation}
                          onChange={(e) => setEditLocation(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingEventId(null)}
                            className="text-xs font-semibold text-slate-600 px-3 py-1.5"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditedEvent(ev.id)}
                            className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3.5 py-1.5 cursor-pointer"
                          >
                            Salvar Alterações
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={ev.statusCode} lang="pt" />
                            <span className="text-xs font-mono text-slate-500">
                              {formatDateTimeEs(ev.occurredAt, shipment.countryCode)}
                            </span>
                            <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600">
                              {ev.source === 'AUTO' ? 'Automático' : 'Manual'}
                            </span>
                          </div>
                          <p className="font-bold text-sm text-slate-900">{ev.titleEs}</p>
                          <p className="text-xs text-slate-600 leading-relaxed">{ev.descriptionEs}</p>
                          <p className="text-xs text-slate-500 flex items-center gap-1 pt-0.5">
                            <MapPin className="w-3.5 h-3.5 text-blue-600" />
                            {ev.locationLabel}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => startEditingEvent(ev)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
                            title="Editar texto ou horário"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            title="Excluir evento"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column: Customer Info, Products & Internal Courier Notes */}
        <aside className="space-y-6">
          {/* Internal Courier Notes */}
          <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-5 space-y-3">
            <h3 className="font-bold text-sm text-amber-950">
              Notas Internas / Contato do Entregador
            </h3>
            <p className="text-xs text-amber-800">
              Privado (nunca aparece para o cliente). Anote telefone do motorista, valor COD, etc.
            </p>
            <textarea
              rows={3}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              placeholder="Ex: Entregador Pedro (+56 9...) sai às 15h"
              className="w-full rounded-xl bg-white border border-amber-200 p-3 text-xs text-slate-800 focus:outline-none focus:border-amber-500"
            />
            <button
              onClick={handleSaveNotes}
              disabled={savingNotes}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold py-2 px-3 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingNotes ? 'Salvando...' : 'Salvar Anotação'}
            </button>
          </div>

          {/* Full Unmasked Customer Address for Merchant */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="font-bold text-sm text-slate-900">
              Endereço Completo do Cliente (Admin)
            </h3>
            <div className="text-xs space-y-1.5 text-slate-700">
              <p>
                <strong>Nome:</strong> {shipment.customerName}
              </p>
              <p>
                <strong>E-mail:</strong> {shipment.customerEmail}
              </p>
              {shipment.customerPhone && (
                <p>
                  <strong>WhatsApp:</strong> {shipment.customerPhone}
                </p>
              )}
              <p>
                <strong>Endereço:</strong> {shipment.addressLine1}{' '}
                {shipment.addressLine2 ? `(${shipment.addressLine2})` : ''}
              </p>
              <p>
                <strong>{country.labelsPt.neighborhood}:</strong> {shipment.neighborhood}
              </p>
              <p>
                <strong>Cidade/Estado:</strong> {shipment.city}, {shipment.state}
              </p>
              {shipment.postalCode && (
                <p>
                  <strong>CEP:</strong> {shipment.postalCode}
                </p>
              )}
              <p>
                <strong>Frete:</strong> {shipment.shippingModel?.namePt}
              </p>
            </div>
          </div>

          {/* Linked Products */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="font-bold text-sm text-slate-900">Produtos Vinculados</h3>
            <div className="space-y-2.5">
              {(shipment.items || []).map((it) => (
                <div key={it.id} className="flex items-center gap-3 p-2 rounded-xl bg-slate-50">
                  {it.productImageSnapshot && (
                    <img
                      src={it.productImageSnapshot}
                      alt={it.productNameEsSnapshot}
                      className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                    />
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
          </div>

          <button
            onClick={handleDeleteShipment}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold py-2.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Excluir Rastreio Permanentemente
          </button>
        </aside>
      </div>
    </div>
  );
}
