import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getPortalSettings, getShopifyStoreById, listShopifyStores } from '@/lib/db/queries';
import { isDemoToken, shopifyAdminFetch } from '@/lib/shopify/client';
import { ShopifyStore } from '@/lib/types';
import {
  ALL_EXPORT_COLUMN_KEYS,
  DEFAULT_COMPLETE_COLUMNS,
  EXPORT_COLUMNS,
  ExportColumnKey
} from '@/lib/constants/exportColumns';

type MatchKey = 'EMAIL' | 'ORDER_ID' | 'SHOPIFY_ID' | 'CPF' | 'FULL_EXCEL' | 'CUSTOM';
type ExportScope = 'SELECTED' | 'ALL' | 'SYNCED_ONLY';

function escapeCsvCell(val: string, delimiter: string): string {
  if (val.includes(delimiter) || val.includes('"') || val.includes('\n') || val.includes('\r')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

const OFFICIAL_APPMAX_HEADER =
  '"Incluir ID do pedido, E-mail ou CPF do cliente na primeira coluna",Código de Rastreamento';

function getAppmaxHeaderForKey(): string {
  return OFFICIAL_APPMAX_HEADER;
}

function appendStoreFilterClauses(
  shopifyStoreId: string,
  clauses: string[],
  args: (string | number)[]
) {
  if (shopifyStoreId === 'MANUAL') {
    clauses.push('s.shopify_store_id IS NULL');
    clauses.push("s.id NOT LIKE 'ship-demo-%'");
  } else if (shopifyStoreId && shopifyStoreId !== 'ALL') {
    clauses.push('s.shopify_store_id = ?');
    args.push(shopifyStoreId);
  } else {
    // Geral (ALL): combine all real connected stores + real manual shipments, excluding seeded demo stores/shipments
    clauses.push("s.id NOT LIKE 'ship-demo-%'");
    clauses.push(
      "(s.shopify_store_id IS NULL OR (st.access_token IS NOT NULL AND st.access_token NOT LIKE 'shpat_demo%' AND st.access_token != 'PENDING_OAUTH'))"
    );
  }
}

async function scanStoreOrdersForAppmaxIds(
  store: ShopifyStore
): Promise<Array<{ shopifyOrderId: string; rawJson: string }>> {
  const candidateOrders: Array<{ shopifyOrderId: string; rawJson: string }> = [];

  const gqlScan = await shopifyAdminFetch<{
    data?: {
      orders?: {
        nodes?: Array<{
          legacyResourceId: string;
          name?: string;
          email?: string | null;
          note?: string | null;
          tags?: string[];
          customAttributes?: Array<{ key?: string; value?: string | null }>;
        }>;
      };
    };
  }>(store, '/graphql.json', {
    method: 'POST',
    body: JSON.stringify({
      query: `
        query AppmaxScanOrders {
          orders(first: 80, sortKey: CREATED_AT, reverse: true) {
            nodes {
              legacyResourceId
              name
              email
              note
              tags
              customAttributes {
                key
                value
              }
            }
          }
        }
      `
    })
  }).catch(() => null);

  if (gqlScan?.data?.orders?.nodes) {
    for (const n of gqlScan.data.orders.nodes) {
      candidateOrders.push({
        shopifyOrderId: String(n.legacyResourceId || ''),
        rawJson: JSON.stringify(n)
      });
    }
    return candidateOrders;
  }

  const restOrders = await shopifyAdminFetch<{ orders?: Array<Record<string, unknown>> }>(
    store,
    '/orders.json?status=any&limit=150'
  ).catch(() => null);
  for (const ord of restOrders?.orders || []) {
    candidateOrders.push({
      shopifyOrderId: String(ord.id || ''),
      rawJson: JSON.stringify(ord)
    });
  }

  return candidateOrders;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();

    // Special Action: Match uploaded Appmax template IDs (e.g. 135457782) against 1 store OR all connected stores (Geral)
    if (body.action === 'MATCH_APPMAX_IDS') {
      const appmaxIds: string[] = Array.isArray(body.appmaxIds)
        ? body.appmaxIds
            .map((x: unknown) => String(x || '').trim().replace(/^"|"$/g, ''))
            .filter((x: string) => /^[0-9A-Za-z_-]+$/.test(x) && !x.toLowerCase().includes('pedido'))
        : [];
      const shopifyStoreId: string = body.shopifyStoreId ? String(body.shopifyStoreId).trim() : 'ALL';

      const matchClauses: string[] = [];
      const matchArgs: (string | number)[] = [];
      appendStoreFilterClauses(shopifyStoreId, matchClauses, matchArgs);
      const storeFilterSql = matchClauses.length > 0 ? `WHERE ${matchClauses.join(' AND ')}` : '';

      const queryLocalShipments = () =>
        db.execute({
          sql: `SELECT s.id, s.tracking_code, s.shopify_store_id, st.store_label AS shopify_store_label,
                       s.shopify_order_id, s.shopify_order_number,
                       s.customer_name, s.customer_email, s.gateway_order_id, s.internal_notes, s.created_at
                FROM shipments s
                LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
                ${storeFilterSql}
                ORDER BY s.created_at DESC
                LIMIT 1000`,
          args: matchArgs
        });

      let shipRes = await queryLocalShipments();

      const matchedMap: Record<string, string> = {};
      for (const r of shipRes.rows) {
        const gw = r.gateway_order_id ? String(r.gateway_order_id).trim() : '';
        const code = String(r.tracking_code || '').trim();
        if (gw && code && appmaxIds.includes(gw)) {
          matchedMap[gw] = code;
        }
      }

      if (Object.keys(matchedMap).length < appmaxIds.length && shopifyStoreId !== 'MANUAL') {
        let storesToScan: ShopifyStore[] = [];
        if (shopifyStoreId === 'ALL') {
          const allStores = await listShopifyStores();
          storesToScan = allStores.filter(
            (st) => !isDemoToken(st.accessToken) && st.accessToken !== 'PENDING_OAUTH'
          );
        } else {
          const single = await getShopifyStoreById(shopifyStoreId);
          if (single && !isDemoToken(single.accessToken) && single.accessToken !== 'PENDING_OAUTH') {
            storesToScan = [single];
          }
        }

        if (storesToScan.length > 0) {
          const scannedPerStore = await Promise.all(
            storesToScan.map(async (st) => ({
              store: st,
              orders: await scanStoreOrdersForAppmaxIds(st)
            }))
          );

          for (const { store, orders } of scannedPerStore) {
            for (const ord of orders) {
              for (const targetAppmaxId of appmaxIds) {
                if (matchedMap[targetAppmaxId]) continue;
                if (ord.rawJson.includes(targetAppmaxId)) {
                  await db
                    .execute({
                      sql: 'UPDATE shipments SET gateway_order_id = ? WHERE shopify_store_id = ? AND shopify_order_id = ?',
                      args: [targetAppmaxId, store.id, ord.shopifyOrderId]
                    })
                    .catch(() => {});
                }
              }
            }
          }

          shipRes = await queryLocalShipments();
        }
      }

      const shipmentsList = shipRes.rows.map((r) => {
        const gw = r.gateway_order_id ? String(r.gateway_order_id).trim() : '';
        const code = String(r.tracking_code || '').trim();
        if (gw && code && appmaxIds.includes(gw)) {
          matchedMap[gw] = code;
        }
        return {
          id: String(r.id),
          trackingCode: code,
          shopifyStoreId: r.shopify_store_id ? String(r.shopify_store_id) : null,
          shopifyStoreLabel: r.shopify_store_label ? String(r.shopify_store_label) : 'Manual',
          shopifyOrderNumber: r.shopify_order_number ? String(r.shopify_order_number) : '',
          customerName: String(r.customer_name || ''),
          customerEmail: String(r.customer_email || ''),
          gatewayOrderId: gw || null,
          createdAt: String(r.created_at || '')
        };
      });

      return NextResponse.json({
        ok: true,
        matchedMap,
        shipments: shipmentsList
      });
    }

    const matchKey: MatchKey = body.matchKey || 'EMAIL';
    const scope: ExportScope = body.scope || 'ALL';
    const includeHeader: boolean = body.includeHeader !== false;
    const shopifyStoreId: string = body.shopifyStoreId ? String(body.shopifyStoreId).trim() : 'ALL';
    const days: string = body.days ? String(body.days) : 'ALL';
    const selectedIds: string[] = Array.isArray(body.shipmentIds)
      ? body.shipmentIds.map((x: unknown) => String(x))
      : [];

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
      appendStoreFilterClauses(shopifyStoreId, clauses, args);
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
    const isCustomExport = matchKey === 'CUSTOM' || matchKey === 'FULL_EXCEL';
    const rawCols = Array.isArray(body.selectedColumns) ? body.selectedColumns : [];
    const activeColumns: ExportColumnKey[] = rawCols.filter((k: unknown): k is ExportColumnKey =>
      ALL_EXPORT_COLUMN_KEYS.includes(String(k) as ExportColumnKey)
    );
    const chosenColumns: ExportColumnKey[] =
      activeColumns.length > 0 ? activeColumns : DEFAULT_COMPLETE_COLUMNS;
    const delimiter = body.delimiter === ';' ? ';' : ',';

    const productsSubquery =
      isCustomExport && chosenColumns.includes('products')
        ? `, (SELECT GROUP_CONCAT(
                si.quantity || 'x ' || si.product_name_es_snapshot ||
                COALESCE(' (' || NULLIF(si.variant_label, '') || ')', ''),
                ' | '
              )
              FROM shipment_items si
              WHERE si.shipment_id = s.id) AS products_summary`
        : '';

    const res = await db.execute({
      sql: `SELECT s.*, st.store_label AS shopify_store_label${productsSubquery}
            FROM shipments s
            LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
            ${whereSql}
            ORDER BY s.created_at DESC
            LIMIT 10000`,
      args
    });

    const storeObj =
      shopifyStoreId && shopifyStoreId !== 'ALL' && shopifyStoreId !== 'MANUAL'
        ? await getShopifyStoreById(shopifyStoreId)
        : null;
    const storeSlug = storeObj
      ? storeObj.storeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      : shopifyStoreId === 'MANUAL'
        ? 'manuais'
        : 'todas-as-lojas';
    const dateStamp = new Date().toISOString().slice(0, 10);

    const lines: string[] = [];
    let skippedCount = 0;

    if (isCustomExport) {
      const colDefByKey = new Map(EXPORT_COLUMNS.map((c) => [c.key, c]));
      const headerRow = chosenColumns
        .map((key) => escapeCsvCell(colDefByKey.get(key)?.header || key, delimiter))
        .join(delimiter);
      if (includeHeader) {
        lines.push(headerRow);
      }

      const breakdownMap = new Map<string, number>();
      let dataCount = 0;

      for (const r of res.rows) {
        const code = String(r.tracking_code || '').trim();
        if (!code && chosenColumns.includes('trackingCode')) {
          skippedCount++;
          continue;
        }
        const orderLabel = String(
          r.gateway_order_id || r.shopify_order_number || r.shopify_order_id || 'MANUAL'
        );
        const cpfDigits = String(r.customer_document || '').replace(/\D/g, '');
        const cityState = [r.city, r.state].filter(Boolean).map(String).join(' - ');
        const addressFull = [r.address_line1, r.address_line2, r.neighborhood, r.postal_code]
          .filter(Boolean)
          .map(String)
          .join(', ');
        const storeLabelName = r.shopify_store_label ? String(r.shopify_store_label) : 'Manual';

        const cellByKey: Record<ExportColumnKey, string> = {
          orderId: orderLabel,
          gatewayOrderId: String(r.gateway_order_id || ''),
          shopifyOrderId: String(r.shopify_order_id || ''),
          customerName: String(r.customer_name || ''),
          customerEmail: String(r.customer_email || ''),
          customerPhone: String(r.customer_phone || ''),
          customerDocument: cpfDigits || String(r.customer_document || ''),
          trackingCode: code,
          trackingLink: code ? `${base}/track/${code}` : '',
          products: String(r.products_summary || ''),
          currentStatus: String(r.current_status || ''),
          country: String(r.country_code || ''),
          cityState,
          address: addressFull,
          store: storeLabelName,
          createdAt: String(r.created_at || '').slice(0, 10)
        };

        lines.push(
          chosenColumns.map((k) => escapeCsvCell(cellByKey[k] ?? '', delimiter)).join(delimiter)
        );
        breakdownMap.set(storeLabelName, (breakdownMap.get(storeLabelName) || 0) + 1);
        dataCount++;
      }

      const storeBreakdown = Array.from(breakdownMap.entries()).map(([label, count]) => ({
        label,
        count
      }));

      return NextResponse.json({
        ok: true,
        totalValid: dataCount,
        skippedCount,
        storeBreakdown,
        sampleLines: lines.slice(0, 6),
        chunks: [
          {
            filename: `rastreios-personalizado-${storeSlug}-${dateStamp}.csv`,
            lineCount: dataCount,
            csvContent: `\uFEFF${lines.join('\r\n')}`
          }
        ]
      });
    }

    // Appmax International Tracking Import Format: 2 columns, max 5,000 rows per file
    const seenKeys = new Set<string>();
    const breakdownMap = new Map<string, number>();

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
          if (cand.length >= 7 && cand.length <= 14) digits = cand;
        }
        if (!digits && r.address_line2) {
          const cand = String(r.address_line2).replace(/\D/g, '');
          if (cand.length >= 7 && cand.length <= 14) digits = cand;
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

      const storeLabelName = r.shopify_store_label ? String(r.shopify_store_label) : 'Manual';
      breakdownMap.set(storeLabelName, (breakdownMap.get(storeLabelName) || 0) + 1);

      lines.push(`${keyVal},${code}`);
    }

    const storeBreakdown = Array.from(breakdownMap.entries()).map(([label, count]) => ({
      label,
      count
    }));

    const MAX_APPMAX_ROWS = 5000;
    const headerLine = includeHeader ? getAppmaxHeaderForKey() : null;
    const chunks: Array<{ filename: string; lineCount: number; csvContent: string }> = [];
    const keySlug = matchKey.toLowerCase();

    if (lines.length <= MAX_APPMAX_ROWS) {
      const allOut = headerLine ? [headerLine, ...lines] : lines;
      chunks.push({
        filename: `appmax-rastreios-${storeSlug}-${keySlug}-${dateStamp}.csv`,
        lineCount: lines.length,
        csvContent: allOut.join('\n')
      });
    } else {
      for (let i = 0; i < lines.length; i += MAX_APPMAX_ROWS) {
        const slice = lines.slice(i, i + MAX_APPMAX_ROWS);
        const allOut = headerLine ? [headerLine, ...slice] : slice;
        const partNum = Math.floor(i / MAX_APPMAX_ROWS) + 1;
        chunks.push({
          filename: `appmax-rastreios-${storeSlug}-${keySlug}-${dateStamp}-parte-${partNum}.csv`,
          lineCount: slice.length,
          csvContent: allOut.join('\n')
        });
      }
    }

    const previewOut = headerLine ? [headerLine, ...lines.slice(0, 6)] : lines.slice(0, 6);

    return NextResponse.json({
      ok: true,
      totalValid: lines.length,
      skippedCount,
      storeBreakdown,
      sampleLines: previewOut,
      chunks
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao gerar CSV Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
