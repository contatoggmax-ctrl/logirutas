import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getPortalSettings, getShopifyStoreById } from '@/lib/db/queries';

type MatchKey = 'EMAIL' | 'ORDER_ID' | 'SHOPIFY_ID' | 'CPF' | 'FULL_EXCEL';
type ExportScope = 'SELECTED' | 'ALL' | 'SYNCED_ONLY';

function escapeCsvCell(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const matchKey: MatchKey = body.matchKey || 'EMAIL';
    const scope: ExportScope = body.scope || 'ALL';
    const shopifyStoreId: string = body.shopifyStoreId ? String(body.shopifyStoreId).trim() : 'ALL';
    const days: string = body.days ? String(body.days) : 'ALL';
    const selectedIds: string[] = Array.isArray(body.shipmentIds)
      ? body.shipmentIds.map((x: unknown) => String(x))
      : [];

    const db = await getDb();
    const settings = await getPortalSettings();
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;
    const base =
      settings.publicBaseUrl === 'https://logirutas.com' && origin.includes('.vercel.app')
        ? origin
        : (settings.publicBaseUrl || origin).replace(/\/$/, '');

    const clauses: string[] = [];
    const args: (string | number)[] = [];

    if (scope === 'SELECTED' && selectedIds.length > 0) {
      const placeholders = selectedIds.map(() => '?').join(', ');
      clauses.push(`s.id IN (${placeholders})`);
      args.push(...selectedIds);
    } else {
      if (shopifyStoreId && shopifyStoreId !== 'ALL') {
        if (shopifyStoreId === 'MANUAL') {
          clauses.push('s.shopify_store_id IS NULL');
        } else {
          clauses.push('s.shopify_store_id = ?');
          args.push(shopifyStoreId);
        }
      }
      if (scope === 'SYNCED_ONLY') {
        clauses.push("(s.shopify_sync_status = 'SYNCED' OR s.shopify_sync_status = 'MANUAL')");
      }
      if (days !== 'ALL') {
        const numDays = Number(days);
        if (Number.isFinite(numDays) && numDays > 0) {
          const minIso = new Date(Date.now() - numDays * 86400_000).toISOString();
          clauses.push('s.created_at >= ?');
          args.push(minIso);
        }
      }
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await db.execute({
      sql: `SELECT s.*, st.store_label AS shopify_store_label
            FROM shipments s
            LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
            ${whereSql}
            ORDER BY s.created_at DESC
            LIMIT 5000`,
      args
    });

    const storeObj =
      shopifyStoreId && shopifyStoreId !== 'ALL' && shopifyStoreId !== 'MANUAL'
        ? await getShopifyStoreById(shopifyStoreId)
        : null;
    const storeSlug = storeObj
      ? storeObj.storeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      : 'logirutas';
    const dateStamp = new Date().toISOString().slice(0, 10);

    const lines: string[] = [];
    let skippedCount = 0;

    if (matchKey === 'FULL_EXCEL') {
      lines.push(
        'Pedido,Cliente,Email,CPF_Documento,Telefone,Pais,Cidade,Codigo_Rastreio,Link_Rastreio,Status,Loja,Data'
      );
      for (const r of res.rows) {
        const code = String(r.tracking_code || '').trim();
        if (!code) continue;
        const orderLabel = String(
          r.gateway_order_id || r.shopify_order_number || r.shopify_order_id || 'MANUAL'
        );
        lines.push(
          [
            escapeCsvCell(orderLabel),
            escapeCsvCell(String(r.customer_name || '')),
            escapeCsvCell(String(r.customer_email || '')),
            escapeCsvCell(String(r.customer_document || '')),
            escapeCsvCell(String(r.customer_phone || '')),
            escapeCsvCell(String(r.country_code || '')),
            escapeCsvCell(String(r.city || '')),
            escapeCsvCell(code),
            escapeCsvCell(`${base}/track/${code}`),
            escapeCsvCell(String(r.current_status || '')),
            escapeCsvCell(String(r.shopify_store_label || 'Manual')),
            escapeCsvCell(String(r.created_at || '').slice(0, 10))
          ].join(',')
        );
      }

      return NextResponse.json({
        ok: true,
        totalValid: Math.max(0, lines.length - 1),
        skippedCount: 0,
        sampleLines: lines.slice(0, 6),
        chunks: [
          {
            filename: `relatorio-rastreios-${storeSlug}-${dateStamp}.csv`,
            lineCount: Math.max(0, lines.length - 1),
            csvContent: `\uFEFF${lines.join('\r\n')}`
          }
        ]
      });
    }

    // Strict Appmax Bulk Import Format: KEY,TRACKING_CODE (no spaces, no header, max 1000 rows per file)
    const seenKeys = new Set<string>();

    for (const r of res.rows) {
      const code = String(r.tracking_code || '').trim().replace(/\s+/g, '');
      if (!code) {
        skippedCount++;
        continue;
      }

      let keyVal = '';
      if (matchKey === 'EMAIL') {
        const em = String(r.customer_email || '').trim().toLowerCase().replace(/\s+/g, '');
        if (!em || em === 'cliente@comprador.com' || !em.includes('@')) {
          skippedCount++;
          continue;
        }
        keyVal = em;
      } else if (matchKey === 'ORDER_ID') {
        const rawOrd = String(
          r.gateway_order_id || r.shopify_order_number || r.shopify_order_id || ''
        )
          .trim()
          .replace(/^#/, '')
          .replace(/\s+/g, '');
        if (!rawOrd) {
          skippedCount++;
          continue;
        }
        keyVal = rawOrd;
      } else if (matchKey === 'SHOPIFY_ID') {
        const rawSid = String(r.shopify_order_id || '')
          .trim()
          .replace(/\s+/g, '');
        if (!rawSid) {
          skippedCount++;
          continue;
        }
        keyVal = rawSid;
      } else if (matchKey === 'CPF') {
        let digits = String(r.customer_document || '').replace(/\D/g, '');
        if (!digits && r.neighborhood) {
          const cand = String(r.neighborhood).replace(/\D/g, '');
          if (cand.length === 11 || cand.length === 14) digits = cand;
        }
        if (!digits && r.address_line2) {
          const cand = String(r.address_line2).replace(/\D/g, '');
          if (cand.length === 11 || cand.length === 14) digits = cand;
        }
        if (!digits) {
          skippedCount++;
          continue;
        }
        keyVal = digits;
      }

      const dedupPair = `${keyVal},${code}`;
      if (seenKeys.has(dedupPair)) continue;
      seenKeys.add(dedupPair);

      lines.push(`${keyVal},${code}`);
    }

    // Split into chunks of 1000 rows (Appmax official limit per upload)
    const MAX_APPMAX_ROWS = 1000;
    const chunks: Array<{ filename: string; lineCount: number; csvContent: string }> = [];
    const keySlug = matchKey.toLowerCase();

    if (lines.length <= MAX_APPMAX_ROWS) {
      chunks.push({
        filename: `appmax-rastreios-${storeSlug}-${keySlug}-${dateStamp}.csv`,
        lineCount: lines.length,
        csvContent: lines.join('\n')
      });
    } else {
      for (let i = 0; i < lines.length; i += MAX_APPMAX_ROWS) {
        const slice = lines.slice(i, i + MAX_APPMAX_ROWS);
        const partNum = Math.floor(i / MAX_APPMAX_ROWS) + 1;
        chunks.push({
          filename: `appmax-rastreios-${storeSlug}-${keySlug}-${dateStamp}-parte-${partNum}.csv`,
          lineCount: slice.length,
          csvContent: slice.join('\n')
        });
      }
    }

    return NextResponse.json({
      ok: true,
      totalValid: lines.length,
      skippedCount,
      sampleLines: lines.slice(0, 6),
      chunks
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao gerar CSV Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
