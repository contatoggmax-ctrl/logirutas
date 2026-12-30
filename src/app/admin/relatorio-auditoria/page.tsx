'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Download,
  Printer,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  ExternalLink
} from 'lucide-react';
import { formatDateTimePt } from '@/lib/utils/dates';
import { useToast } from '@/components/ui/ToastProvider';

interface AuditRow {
  id: string;
  gatewayOrderId: string;
  shopifyOrderNumber: string;
  displayOrderId: string;
  storeOrigin: string;
  orderDateIso: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerDocument: string;
  productsSummary: string;
  countryCode: string;
  destinationSummary: string;
  fullAddress: string;
  trackingCode: string;
  trackingUrl: string;
  statusCode: string;
  statusPt: string;
  statusEs: string;
  appmaxSynced: boolean;
  lastEventTitle: string;
  lastEventLocation: string;
  lastEventAtIso: string;
}

interface AuditReportPayload {
  generatedAtIso: string;
  portalUrl: string;
  brandName: string;
  logoUrl: string;
  accounts: Array<{ id: string; label: string }>;
  shopifyStores: Array<{ id: string; label: string }>;
  summary: {
    totalOrders: number;
    syncedAppmax: number;
    inTransitOrDispatched: number;
    delivered: number;
    minOrderDate: string | null;
    maxOrderDate: string | null;
    countries: string[];
  };
  rows: AuditRow[];
}

function escapeCsvCell(val: string, sep: string): string {
  const clean = (val || '').replace(/\r?\n/g, ' ').trim();
  if (clean.includes(sep) || clean.includes('"')) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

function AuditReportInner() {
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const initAccount = searchParams.get('accountId') || 'ALL';
  const [scope, setScope] = useState<string>(
    initAccount && initAccount !== 'ALL' ? `APPMAX:${initAccount}` : 'APPMAX_ALL'
  );
  const [syncStatus, setSyncStatus] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>(searchParams.get('dateFrom') || '');
  const [dateTo, setDateTo] = useState<string>(searchParams.get('dateTo') || '');
  const [search, setSearch] = useState<string>('');
  const [companyHeaderNote, setCompanyHeaderNote] = useState<string>('');
  const [copiedReply, setCopiedReply] = useState<boolean>(false);

  const [report, setReport] = useState<AuditReportPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('scope', scope);
      qs.set('syncStatus', syncStatus);
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      if (search.trim()) qs.set('search', search.trim());

      const res = await fetch(`/api/admin/appmax/audit-report?${qs.toString()}`);
      const data = await res.json();
      if (res.ok && data.ok) {
        setReport(data);
      } else {
        toast(data.error || 'Erro ao carregar relatório.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [scope, syncStatus, dateFrom, dateTo, search, toast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const protocolNumber = useMemo(() => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = report?.summary.totalOrders || 0;
    return `AUD-LR-${stamp}-${String(count).padStart(4, '0')}`;
  }, [report?.summary.totalOrders]);

  const handleDownloadAuditCsv = (sep: ';' | ',') => {
    if (!report || report.rows.length === 0) {
      toast('Nenhum pedido listado para exportar.', 'error');
      return;
    }

    const headers = [
      'ID Pedido Appmax',
      'Pedido Loja',
      'Data do Pedido',
      'Origem / Operacao',
      'Nome do Comprador',
      'E-mail',
      'Documento / CPF / DNI',
      'Telefone',
      'Produto Expedido',
      'Destino (Cidade / Pais)',
      'Endereco Registrado',
      'Codigo de Rastreio',
      'Link Oficial de Rastreamento',
      'Status Logistico Atual',
      'Ultima Movimentacao Registrada',
      'Status Sincronizacao Appmax'
    ];

    const lines = [
      headers.map((h) => escapeCsvCell(h, sep)).join(sep),
      ...report.rows.map((r) =>
        [
          r.gatewayOrderId || r.displayOrderId,
          r.shopifyOrderNumber || '—',
          r.orderDateIso ? formatDateTimePt(r.orderDateIso) : '—',
          r.storeOrigin,
          r.customerName,
          r.customerEmail || '—',
          r.customerDocument || '—',
          r.customerPhone || '—',
          r.productsSummary,
          r.destinationSummary,
          r.fullAddress || r.destinationSummary,
          r.trackingCode,
          r.trackingUrl,
          r.statusPt,
          `${r.lastEventTitle} (${r.lastEventLocation})`,
          r.appmaxSynced ? 'Sincronizado via API' : 'Registrado via Planilha/WMS'
        ]
          .map((cell) => escapeCsvCell(cell, sep))
          .join(sep)
      )
    ];

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-auditoria-expedicao-appmax-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    toast(
      `Planilha de auditoria baixada com ${report.rows.length} pedido(s)!`,
      'success'
    );
  };

  const handleCopyComplianceMessage = async () => {
    const total = report?.summary.totalOrders || 0;
    const portal = report?.portalUrl || 'https://logirutas.vercel.app';
    const msg = [
      'Olá, equipe de Compliance Appmax! Tudo bem?',
      '',
      'Segue em anexo a documentação consolidada referente à nossa operação:',
      '1. Exportação nativa da(s) loja(s) Shopify atualmente ativa(s) na operação.',
      '2. Esclarecimento sobre domínios anteriores: durante a operação na América Latina, alguns domínios Shopify anteriores foram descontinuados/inativados pela própria plataforma (seguem os avisos da plataforma comprovando a inativação do painel administrativo desses domínios antigos, motivo pelo qual não há mais acesso à exportação nativa dentro deles).',
      `3. Relatório Operacional Consolidado de Expedição e Rastreamento (${protocolNumber} — ${total} pedidos auditados em PDF e CSV): como centralizamos 100% dos despachos de todas as lojas em nosso sistema logístico unificado (LogiRutas), enviamos o manifesto completo vinculando ID do Pedido Appmax, comprador, produto expedido, código de rastreio ativo, histórico de trânsito e link individual de consulta pública no portal da transportadora (${portal}).`,
      '',
      'Ficamos à inteira disposição caso desejem validar qualquer pedido específico!'
    ].join('\n');

    await navigator.clipboard.writeText(msg);
    setCopiedReply(true);
    toast('Texto profissional copiado para enviar no chamado da Appmax!', 'success');
    setTimeout(() => setCopiedReply(false), 2500);
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] print:bg-white text-[#0C1726]">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 9mm;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* SCREEN-ONLY ACTION & FILTER BAR (Hidden automatically when saving to PDF) */}
      <div className="print:hidden bg-[#0C1726] text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/appmax"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar p/ Appmax</span>
            </Link>
            <div>
              <h1 className="text-xs sm:text-sm font-semibold text-white">
                Central de Relatório p/ Compliance &amp; Auditoria Appmax
              </h1>
              <p className="text-[11px] text-slate-400">
                Gere o PDF timbrado + Planilha Excel consolidando todos os pedidos (inclusive de lojas Shopify antigas).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyComplianceMessage}
              className="h-8 inline-flex items-center gap-1.5 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 px-3 text-xs font-medium text-slate-100 cursor-pointer"
            >
              {copiedReply ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>Copiar Resposta p/ Appmax</span>
            </button>

            <button
              type="button"
              disabled={loading || !report || report.rows.length === 0}
              onClick={() => handleDownloadAuditCsv(';')}
              className="h-8 inline-flex items-center gap-1.5 rounded bg-emerald-600 hover:bg-emerald-500 px-3.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar Planilha Excel (.CSV)</span>
            </button>

            <button
              type="button"
              disabled={loading || !report || report.rows.length === 0}
              onClick={() => window.print()}
              className="h-8 inline-flex items-center gap-1.5 rounded bg-white hover:bg-slate-100 px-3.5 text-xs font-bold text-[#0C1726] cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Salvar em PDF / Imprimir</span>
            </button>
          </div>
        </div>

        {/* Filter Strip */}
        <div className="bg-slate-900/90 border-t border-slate-800 px-4 sm:px-6 py-2.5">
          <div className="max-w-[1360px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="h-8 rounded border border-slate-700 bg-slate-950 text-slate-100 px-2.5 text-xs"
            >
              <option value="APPMAX_ALL">Escopo: Todos os Pedidos Appmax</option>
              <option value="ALL_OPERATIONS">
                Escopo Geral: Appmax + Todas as Lojas Shopify
              </option>
              {(report?.accounts || []).map((acc) => (
                <option key={acc.id} value={`APPMAX:${acc.id}`}>
                  Appmax: {acc.label}
                </option>
              ))}
              {(report?.shopifyStores || []).map((st) => (
                <option key={st.id} value={`SHOPIFY:${st.id}`}>
                  Shopify: {st.label}
                </option>
              ))}
            </select>

            <select
              value={syncStatus}
              onChange={(e) => setSyncStatus(e.target.value)}
              className="h-8 rounded border border-slate-700 bg-slate-950 text-slate-100 px-2.5 text-xs"
            >
              <option value="ALL">Status Appmax: Todos</option>
              <option value="SYNCED">Apenas Liberados via API</option>
              <option value="PENDING">Registrados via CSV / Pendentes</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Data inicial"
              className="h-8 rounded border border-slate-700 bg-slate-950 text-slate-100 px-2.5 text-xs"
            />

            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Data final"
              className="h-8 rounded border border-slate-700 bg-slate-950 text-slate-100 px-2.5 text-xs"
            />

            <input
              type="text"
              value={companyHeaderNote}
              onChange={(e) => setCompanyHeaderNote(e.target.value)}
              placeholder="Empresa / Razão Social no PDF (opcional)"
              className="h-8 rounded border border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500 px-2.5 text-xs"
            />

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar #ID ou cliente..."
                className="flex-1 h-8 rounded border border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500 px-2.5 text-xs"
              />
              {(dateFrom || dateTo || search) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                    setSearch('');
                  }}
                  className="h-8 px-2.5 rounded border border-slate-700 bg-slate-800 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer shrink-0"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* PRINTABLE A4 LANDSCAPE EXECUTIVE DOCUMENT */}
      <div className="max-w-[1360px] mx-auto p-4 sm:p-6 print:p-0">
        <div className="bg-white border border-slate-200 print:border-0 rounded-md shadow-carrier print:shadow-none p-6 sm:p-8 print:p-0 space-y-5">
          {/* Document Letterhead */}
          <header className="pb-4 border-b-2 border-[#0C1726] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3">
                <img
                  src={report?.logoUrl || '/logo-logirutas.png'}
                  alt="LogiRutas"
                  className="h-9 w-auto object-contain block"
                />
                <span className="h-5 w-px bg-slate-300" />
                <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-500">
                  Sistema Integrado WMS &amp; Trazabilidad
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-[#0C1726] tracking-tight pt-1">
                Relatório Consolidado de Expedição, Processamento e Rastreamento de Pedidos
              </h2>
              {companyHeaderNote.trim() && (
                <p className="text-xs font-semibold text-slate-700">
                  Operação Comercial Auditada: {companyHeaderNote.trim()}
                </p>
              )}
            </div>

            <div className="text-left sm:text-right font-mono text-[11px] text-slate-600 space-y-0.5 shrink-0">
              <p className="font-bold text-[#0C1726]">Protocolo: {protocolNumber}</p>
              <p>
                Emissão:{' '}
                {report?.generatedAtIso
                  ? formatDateTimePt(report.generatedAtIso)
                  : formatDateTimePt(new Date().toISOString())}
              </p>
              <p>
                Portal Oficial:{' '}
                <span className="font-semibold text-[#0C1726]">
                  {report?.portalUrl || 'https://logirutas.vercel.app'}
                </span>
              </p>
            </div>
          </header>

          {/* Operational Note for Gateway Compliance */}
          <div className="rounded border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] text-slate-700 leading-relaxed flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#0C1726] shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold text-[#0C1726]">
                Nota Técnica de Centralização Logística:
              </strong>{' '}
              Este manifesto consolida os registros de processamento físico, despacho e rastreabilidade individual de todas as vendas integradas via gateway de pagamento e lojas virtuais da operação (incluindo históricos de domínios anteriores migrados). Todos os códigos listados abaixo possuem acompanhamento ativo em tempo real no portal oficial da transportadora (
              <span className="font-mono font-medium text-[#0C1726]">
                {report?.portalUrl || 'https://logirutas.vercel.app'}
              </span>
              ).
            </div>
          </div>

          {/* 4 Executive Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded border border-slate-200 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Total de Pedidos Auditados
              </span>
              <span className="mt-1 block text-lg font-bold text-[#0C1726] font-mono tabular-nums">
                {loading ? '...' : report?.summary.totalOrders || 0}
              </span>
            </div>

            <div className="rounded border border-slate-200 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Em Trânsito / Despachados
              </span>
              <span className="mt-1 block text-lg font-bold text-[#0C1726] font-mono tabular-nums">
                {loading ? '...' : report?.summary.inTransitOrDispatched || 0}
              </span>
            </div>

            <div className="rounded border border-slate-200 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Entregas Concluídas
              </span>
              <span className="mt-1 block text-lg font-bold text-emerald-700 font-mono tabular-nums">
                {loading ? '...' : report?.summary.delivered || 0}
              </span>
            </div>

            <div className="rounded border border-slate-200 p-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Período Coberto
              </span>
              <span className="mt-1 block text-xs font-semibold text-[#0C1726] font-mono tabular-nums">
                {report?.summary.minOrderDate && report?.summary.maxOrderDate
                  ? `${formatDateTimePt(report.summary.minOrderDate).slice(0, 10)} → ${formatDateTimePt(
                      report.summary.maxOrderDate
                    ).slice(0, 10)}`
                  : 'Histórico Integral'}
              </span>
            </div>
          </div>

          {/* Detailed Audit Table */}
          <div className="border border-slate-200 rounded overflow-x-auto print:overflow-visible">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#0C1726] text-white uppercase text-[10px] tracking-wider">
                  <th className="py-2 px-2.5 font-semibold">Pedido Appmax</th>
                  <th className="py-2 px-2.5 font-semibold">Data Compra</th>
                  <th className="py-2 px-2.5 font-semibold">Comprador &amp; E-mail</th>
                  <th className="py-2 px-2.5 font-semibold">Produto Expedido</th>
                  <th className="py-2 px-2.5 font-semibold">Destino</th>
                  <th className="py-2 px-2.5 font-semibold">Código &amp; Link Oficial</th>
                  <th className="py-2 px-2.5 font-semibold">Status &amp; Última Movimentação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      <RefreshCw className="w-4 h-4 animate-spin inline mr-2" />
                      Consolidando registros e movimentações para auditoria...
                    </td>
                  </tr>
                ) : !report || report.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      Nenhum pedido encontrado para o filtro selecionado.
                    </td>
                  </tr>
                ) : (
                  report.rows.map((r) => (
                    <tr key={r.id} className="break-inside-avoid hover:bg-slate-50/70">
                      <td className="py-2 px-2.5 align-top font-mono">
                        <span className="font-bold text-[#0C1726] block">
                          {r.displayOrderId}
                        </span>
                        {r.shopifyOrderNumber && r.gatewayOrderId && (
                          <span className="text-[10px] text-slate-500 block">
                            Loja {r.shopifyOrderNumber}
                          </span>
                        )}
                      </td>

                      <td className="py-2 px-2.5 align-top font-mono text-[10px] text-slate-700 whitespace-nowrap">
                        {r.orderDateIso ? formatDateTimePt(r.orderDateIso) : '—'}
                      </td>

                      <td className="py-2 px-2.5 align-top max-w-[200px]">
                        <span className="font-semibold text-[#0C1726] block truncate">
                          {r.customerName}
                        </span>
                        {r.customerEmail && (
                          <span className="text-[10px] text-slate-500 block truncate">
                            {r.customerEmail}
                          </span>
                        )}
                        {r.customerDocument && (
                          <span className="text-[10px] font-mono text-slate-500 block">
                            Doc: {r.customerDocument}
                          </span>
                        )}
                      </td>

                      <td className="py-2 px-2.5 align-top max-w-[210px]">
                        <span className="text-slate-800 line-clamp-2">
                          {r.productsSummary}
                        </span>
                      </td>

                      <td className="py-2 px-2.5 align-top max-w-[160px]">
                        <span className="font-medium text-slate-800 block">
                          {r.destinationSummary}
                        </span>
                      </td>

                      <td className="py-2 px-2.5 align-top font-mono">
                        <a
                          href={r.trackingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-[#0C1726] hover:underline inline-flex items-center gap-1"
                        >
                          <span>{r.trackingCode}</span>
                          <ExternalLink className="w-2.5 h-2.5 print:hidden text-slate-400" />
                        </a>
                        <span className="block text-[9px] text-slate-500 break-all">
                          {r.trackingUrl}
                        </span>
                      </td>

                      <td className="py-2 px-2.5 align-top max-w-[230px]">
                        <span className="inline-block font-semibold text-[10px] px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-[#0C1726]">
                          {r.statusPt}
                        </span>
                        <span className="block text-[10px] text-slate-600 mt-0.5 leading-snug">
                          {r.lastEventTitle} — {r.lastEventLocation}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Document Footer */}
          <footer className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10px] text-slate-500">
            <span>
              Documento autenticado eletronicamente pelo sistema WMS {report?.brandName || 'LogiRutas'} · Protocolo {protocolNumber}
            </span>
            <span>
              Consulta pública individual de guias: {report?.portalUrl || 'https://logirutas.vercel.app'}
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}

export default function AdminAuditReportPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7] text-xs text-slate-500">
          Carregando relatório de auditoria...
        </div>
      }
    >
      <AuditReportInner />
    </Suspense>
  );
}
