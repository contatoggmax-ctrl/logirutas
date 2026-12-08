'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, X, CheckCircle2 } from 'lucide-react';
import { useToast } from '@/components/ui/ToastProvider';

type MatchKey = 'EMAIL' | 'ORDER_ID' | 'CPF' | 'SHOPIFY_ID' | 'FULL_EXCEL';
type ExportScope = 'SELECTED' | 'ALL' | 'SYNCED_ONLY';

interface CsvChunk {
  filename: string;
  lineCount: number;
  csvContent: string;
}

export function AppmaxCsvExportModal({
  open,
  onClose,
  shopifyStoreId,
  storeLabel,
  selectedIds
}: {
  open: boolean;
  onClose: () => void;
  shopifyStoreId: string;
  storeLabel: string;
  selectedIds: string[];
}) {
  const { toast } = useToast();
  const [matchKey, setMatchKey] = useState<MatchKey>('EMAIL');
  const [scope, setScope] = useState<ExportScope>(selectedIds.length > 0 ? 'SELECTED' : 'ALL');
  const [days, setDays] = useState<string>('10');
  const [loading, setLoading] = useState(false);
  const [totalValid, setTotalValid] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [sampleLines, setSampleLines] = useState<string[]>([]);
  const [chunks, setChunks] = useState<CsvChunk[]>([]);

  useEffect(() => {
    if (open) {
      setScope(selectedIds.length > 0 ? 'SELECTED' : 'ALL');
    }
  }, [open, selectedIds.length]);

  const generatePreview = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/shipments/export-appmax', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchKey,
          scope,
          shopifyStoreId,
          days,
          shipmentIds: selectedIds
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTotalValid(data.totalValid || 0);
        setSkippedCount(data.skippedCount || 0);
        setSampleLines(data.sampleLines || []);
        setChunks(data.chunks || []);
      } else {
        toast(data.error || 'Erro ao preparar CSV.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [open, matchKey, scope, shopifyStoreId, days, selectedIds, toast]);

  useEffect(() => {
    generatePreview();
  }, [generatePreview]);

  if (!open) return null;

  const downloadChunk = (chunk: CsvChunk) => {
    const blob = new Blob([chunk.csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = chunk.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`Arquivo ${chunk.filename} (${chunk.lineCount} códigos) baixado!`, 'success');
  };

  const matchKeyLabel =
    matchKey === 'EMAIL'
      ? 'E-mail'
      : matchKey === 'CPF'
        ? 'CPF'
        : 'ID do pedido';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-slate-900">
                Exportar CSV Pronto para Appmax
              </h2>
              <p className="text-xs text-slate-500">
                Escopo atual: <strong>{storeLabel}</strong> • Padrão oficial Appmax (máx. 1.000 linhas/arquivo)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                1. Critério de Vínculo na Appmax (Configurações → Importação de Códigos de Rastreio)
              </label>
              <select
                value={matchKey}
                onChange={(e) => setMatchKey(e.target.value as MatchKey)}
                className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
              >
                <option value="EMAIL">
                  E-mail do Cliente + Rastreio (Recomendado p/ Shopify → Appmax: email,CODIGO)
                </option>
                <option value="ORDER_ID">
                  ID / Número do Pedido + Rastreio (id_pedido,CODIGO)
                </option>
                <option value="CPF">
                  CPF / Documento sem máscara + Rastreio (19100000000,CODIGO)
                </option>
                <option value="SHOPIFY_ID">
                  ID Interno Numérico Shopify + Rastreio (5891023941,CODIGO)
                </option>
                <option value="FULL_EXCEL">
                  Planilha Completa p/ Conferência no Excel (Todas as colunas + Link)
                </option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                2. Quais Guias Exportar
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as ExportScope)}
                className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800"
              >
                <option value="ALL">Todos os pedidos ({storeLabel})</option>
                <option value="SYNCED_ONLY">Apenas já Processados / Sincronizados</option>
                {selectedIds.length > 0 && (
                  <option value="SELECTED">
                    Apenas selecionados na tabela ({selectedIds.length})
                  </option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                3. Período
              </label>
              <select
                value={days}
                onChange={(e) => setDays(e.target.value)}
                disabled={scope === 'SELECTED'}
                className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800 disabled:opacity-50"
              >
                <option value="10">Últimos 10 dias (Prazo Appmax)</option>
                <option value="1">Hoje (24h)</option>
                <option value="30">Últimos 30 dias</option>
                <option value="ALL">Todo o histórico</option>
              </select>
            </div>
          </div>

          {/* Live Preview */}
          <div className="rounded-xl bg-slate-900 text-slate-100 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-emerald-300">
                {loading
                  ? 'Gerando prévia...'
                  : `${totalValid} código(s) prontos para importar${skippedCount > 0 ? ` (${skippedCount} ignorado(s) sem dado desta chave)` : ''}`}
              </span>
              <span className="text-slate-400 font-mono">Formato CSV sem espaços</span>
            </div>
            <pre className="text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
              {sampleLines.length > 0
                ? sampleLines.join('\n')
                : 'Nenhum pedido encontrado para este filtro/período (tente mudar o Período para "Todo o histórico").'}
            </pre>
          </div>

          {/* Quick How-to on Appmax */}
          {matchKey !== 'FULL_EXCEL' && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Onde enviar na Appmax para liberar seu saque:
              </p>
              <p>
                No painel da <strong>Appmax</strong> → menu <strong>Configurações</strong> →{' '}
                <strong>Importação de Códigos de Rastreio</strong> → escolha o filtro{' '}
                <strong>&ldquo;{matchKeyLabel}&rdquo;</strong> e anexe o arquivo <code>.csv</code> abaixo.
              </p>
            </div>
          )}
        </div>

        {/* Footer / Download Buttons */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 px-4 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Fechar
          </button>

          {chunks.map((chunk, idx) => (
            <button
              key={chunk.filename}
              type="button"
              disabled={loading || totalValid === 0}
              onClick={() => downloadChunk(chunk)}
              className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              {chunks.length > 1
                ? `Baixar Parte ${idx + 1} (${chunk.lineCount} linhas)`
                : `Baixar CSV Appmax (${totalValid})`}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
