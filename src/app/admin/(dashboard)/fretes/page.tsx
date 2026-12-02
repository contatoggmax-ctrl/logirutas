'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Clock, Trash2, Truck, RotateCcw } from 'lucide-react';
import { AutoStepRule, ShippingModel, ShippingUnit } from '@/lib/types';
import { useToast } from '@/components/ui/ToastProvider';

export default function AdminFretesPage() {
  const { toast } = useToast();
  const [models, setModels] = useState<ShippingModel[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [namePt, setNamePt] = useState('');
  const [nameEs, setNameEs] = useState('');
  const [badgeEs, setBadgeEs] = useState('');
  const [unit, setUnit] = useState<ShippingUnit>('business_days');
  const [minValue, setMinValue] = useState(3);
  const [maxValue, setMaxValue] = useState(6);
  const [isExpress, setIsExpress] = useState(false);
  const [partnerHandoffDefault, setPartnerHandoffDefault] = useState(false);
  const [absentRetryDefault, setAbsentRetryDefault] = useState(false);
  const [dispatchHours, setDispatchHours] = useState(12);
  const [transitHours, setTransitHours] = useState(36);
  const [hubHours, setHubHours] = useState(72);

  const loadModels = useCallback(async () => {
    const res = await fetch('/api/admin/shipping-models');
    const data = await res.json();
    if (res.ok) setModels(data.models || []);
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const autoRules: AutoStepRule[] = [
      { offsetHours: Number(dispatchHours), statusCode: 'DISPATCHED' },
      { offsetHours: Number(transitHours), statusCode: 'IN_TRANSIT' },
      { offsetHours: Number(hubHours), statusCode: 'AT_DESTINATION_HUB' }
    ];

    const res = await fetch('/api/admin/shipping-models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        namePt,
        nameEs,
        badgeEs,
        unit,
        minValue,
        maxValue,
        isExpress,
        partnerHandoffDefault,
        absentRetryDefault,
        autoRules
      })
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Erro ao criar modelo.', 'error');
      return;
    }
    toast('Novo modelo de frete cadastrado!', 'success');
    setShowForm(false);
    setNamePt('');
    setNameEs('');
    setBadgeEs('');
    setPartnerHandoffDefault(false);
    setAbsentRetryDefault(false);
    loadModels();
  };

  const handleToggleModelRule = async (
    m: ShippingModel,
    field: 'partnerHandoffDefault' | 'absentRetryDefault'
  ) => {
    setBusyId(m.id);
    try {
      const nextVal = !m[field];
      const res = await fetch(`/api/admin/shipping-models/${m.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: nextVal })
      });
      if (res.ok) {
        toast(
          `${m.namePt}: regra ${nextVal ? 'ATIVADA' : 'DESATIVADA'} por padrão para novos pedidos.`,
          'info'
        );
        loadModels();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (m: ShippingModel) => {
    if (!confirm(`Remover o modelo "${m.namePt}"?`)) return;
    await fetch(`/api/admin/shipping-models/${m.id}`, { method: 'DELETE' });
    toast('Modelo removido.', 'info');
    loadModels();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Tabelas de Prazo & Regras por Modelo de Frete (SLAs)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ative ou desative em cada modalidade (24–48h, 6 dias, 15 dias, etc.) a transferência para transportadora parceira (+24h) e o ciclo de 3 tentativas por destinatário ausente (+5 dias úteis).
          </p>
        </div>

        <button
          onClick={() => setShowForm((v) => !v)}
          className="h-9 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs px-3.5 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo modelo de frete
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-lg border border-slate-200 p-5 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-sm text-slate-900">Cadastrar Modalidade de Envio</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome no Admin (PT-BR) *
              </label>
              <input
                type="text"
                value={namePt}
                onChange={(e) => setNamePt(e.target.value)}
                required
                placeholder="Ex: Express 72 horas"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome para o Cliente (Espanhol) *
              </label>
              <input
                type="text"
                value={nameEs}
                onChange={(e) => setNameEs(e.target.value)}
                required
                placeholder="Ex: Express 48–72 h"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Badge Curto (Opcional)
              </label>
              <input
                type="text"
                value={badgeEs}
                onChange={(e) => setBadgeEs(e.target.value)}
                placeholder="Ex: Express 72 h"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unidade de Cálculo
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as ShippingUnit)}
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs bg-white"
              >
                <option value="hours">Horas corridas</option>
                <option value="business_days">Dias úteis</option>
                <option value="calendar_days">Dias corridos</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prazo Mínimo</label>
              <input
                type="number"
                min={1}
                value={minValue}
                onChange={(e) => setMinValue(Number(e.target.value))}
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prazo Máximo</label>
              <input
                type="number"
                min={1}
                value={maxValue}
                onChange={(e) => setMaxValue(Number(e.target.value))}
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <label className="flex items-center gap-2 h-9 cursor-pointer">
              <input
                type="checkbox"
                checked={isExpress}
                onChange={(e) => setIsExpress(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span className="text-xs font-medium text-slate-800">Modalidade Express</span>
            </label>
          </div>

          {/* Default Contingency Toggles for New Model */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={partnerHandoffDefault}
                onChange={(e) => setPartnerHandoffDefault(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <div className="text-xs">
                <strong className="text-slate-900 block">
                  Ativar Transportadora Parceira (+24h) por padrão
                </strong>
                <span className="text-slate-500 text-[11px]">
                  Antes da agência local, transfere p/ parceira regional e soma +24h ao prazo.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={absentRetryDefault}
                onChange={(e) => setAbsentRetryDefault(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <div className="text-xs">
                <strong className="text-slate-900 block">
                  Ativar Destinatário Ausente & 3 Tentativas (+5 dias úteis)
                </strong>
                <span className="text-slate-500 text-[11px]">
                  Ao sair p/ entrega, retorna à agência local e agenda tentativas em +24h e +48h.
                </span>
              </div>
            </label>
          </div>

          <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-2.5">
            <span className="text-xs font-medium text-slate-700 block">
              Horários base da régua automática inicial (em horas após a hora do pedido):
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">1. Despachado (+h)</label>
                <input
                  type="number"
                  min={1}
                  value={dispatchHours}
                  onChange={(e) => setDispatchHours(Number(e.target.value))}
                  className="w-full h-8 rounded border border-slate-300 bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">2. Em Trânsito (+h)</label>
                <input
                  type="number"
                  min={2}
                  value={transitHours}
                  onChange={(e) => setTransitHours(Number(e.target.value))}
                  className="w-full h-8 rounded border border-slate-300 bg-white px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  3. Agência Local (+h)
                </label>
                <input
                  type="number"
                  min={3}
                  value={hubHours}
                  onChange={(e) => setHubHours(Number(e.target.value))}
                  className="w-full h-8 rounded border border-slate-300 bg-white px-2.5 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="h-8 rounded-md border border-slate-300 px-3.5 text-xs font-medium text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-8 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-4 cursor-pointer"
            >
              Salvar modalidade
            </button>
          </div>
        </form>
      )}

      {/* Existing Shipping Models Grid with Interactive Contingency Switches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {models.map((m) => (
          <div
            key={m.id}
            className="bg-white rounded-lg border border-slate-200 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-700" />
                  <h3 className="font-semibold text-sm text-slate-900">{m.namePt}</h3>
                  {m.isExpress && (
                    <span className="text-[10px] font-semibold bg-slate-900 text-white px-2 py-0.5 rounded">
                      EXPRESS
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exibido ao cliente: <strong className="text-slate-700">{m.nameEs}</strong> · Base:{' '}
                  {m.minValue} a {m.maxValue}{' '}
                  {m.unit === 'hours' ? 'horas' : m.unit === 'business_days' ? 'dias úteis' : 'dias'}
                </p>
              </div>

              <button
                onClick={() => handleDelete(m)}
                className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                title="Remover modelo"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            {/* Interactive Contingency Toggles per Shipping Model */}
            <div className="space-y-2.5 pt-1 border-t border-slate-100">
              <div className="flex items-start justify-between gap-3 p-3 rounded-md bg-slate-50 border border-slate-200/80">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Truck className="w-3.5 h-3.5 text-slate-600" />
                    <span>Transportadora Parceira a Caminho da Agência (+24h)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Quando ativo neste frete, inclui a transferência p/ transportadora parceira antes da agência local e soma automaticamente <strong>+24 horas</strong> ao prazo do pedido.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyId === m.id}
                  onClick={() => handleToggleModelRule(m, 'partnerHandoffDefault')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 transition-colors cursor-pointer ${
                    m.partnerHandoffDefault
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {m.partnerHandoffDefault ? 'ATIVO (+24h)' : 'DESATIVADO'}
                </button>
              </div>

              <div className="flex items-start justify-between gap-3 p-3 rounded-md bg-slate-50 border border-slate-200/80">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                    <span>Ausente na Entrega & 3 Tentativas (+5 dias úteis)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Ao sair para entrega (1ª tentativa), informa que ninguém recebeu e voltou à agência local, agenda 2ª (+24h) e 3ª (+48h) tentativas mostrando o dia ao cliente e soma <strong>+5 dias úteis</strong>.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyId === m.id}
                  onClick={() => handleToggleModelRule(m, 'absentRetryDefault')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 transition-colors cursor-pointer ${
                    m.absentRetryDefault
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {m.absentRetryDefault ? 'ATIVO (+5d úteis)' : 'DESATIVADO'}
                </button>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-slate-700">Cronograma inicial:</span>
              {m.autoRules.map((r, i) => (
                <span
                  key={i}
                  className="bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded font-mono text-[10px]"
                >
                  +{r.offsetHours}h {r.statusCode}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
