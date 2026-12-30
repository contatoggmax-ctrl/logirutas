import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { generateUniqueTrackingCode } from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action: 'CHECK_DUPLICATES' | 'GENERATE_CSV_ONLY' =
      body.action === 'GENERATE_CSV_ONLY' ? 'GENERATE_CSV_ONLY' : 'CHECK_DUPLICATES';

    const rawIds: unknown[] = Array.isArray(body.orderIds) ? body.orderIds : [];
    const uniqueIds = Array.from(
      new Set(
        rawIds
          .map((x) => String(x || '').trim().replace(/^#/, ''))
          .filter((x) => /^\d{5,15}$/.test(x))
      )
    );

    if (uniqueIds.length === 0) {
      return NextResponse.json({
        ok: true,
        existingInPanel: {},
        existingCsvOnly: {},
        codeMap: {}
      });
    }

    const db = await getDb();

    // If pasted text from Appmax carried real Appmax purchase dates, backfill order_created_at on matching shipments immediately
    const orderDateHints =
      body.orderDateHints && typeof body.orderDateHints === 'object'
        ? (body.orderDateHints as Record<string, string>)
        : {};
    for (const [hintOrderId, hintIso] of Object.entries(orderDateHints)) {
      if (hintOrderId && hintIso) {
        await db
          .execute({
            sql: 'UPDATE shipments SET order_created_at = COALESCE(order_created_at, ?) WHERE gateway_order_id = ?',
            args: [hintIso, hintOrderId]
          })
          .catch(() => {});
      }
    }

    // Query existing shipments in chunks of 200 SQL parameters
    const existingInPanel: Record<
      string,
      {
        trackingCode: string;
        customerName: string;
        customerEmail: string;
        customerDocument: string;
        productsSummary: string;
        currentStatus: string;
        orderCreatedAt: string;
        appmaxSynced: boolean;
      }
    > = {};

    const existingCsvOnly: Record<string, string> = {};

    const CHUNK = 200;
    for (let i = 0; i < uniqueIds.length; i += CHUNK) {
      const slice = uniqueIds.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(', ');

      const [shipRes, csvRes] = await Promise.all([
        db.execute({
          sql: `SELECT s.gateway_order_id, s.tracking_code, s.customer_name, s.customer_email,
                       s.customer_document, s.appmax_sync_status, s.current_status,
                       COALESCE(s.order_created_at, s.created_at) AS effective_order_date,
                       (SELECT GROUP_CONCAT(
                          si.quantity || 'x ' || si.product_name_es_snapshot ||
                          COALESCE(' (' || NULLIF(si.variant_label, '') || ')', ''),
                          ' | '
                        )
                        FROM shipment_items si
                        WHERE si.shipment_id = s.id) AS products_summary
                FROM shipments s
                WHERE s.gateway_order_id IN (${placeholders})`,
          args: slice
        }),
        db.execute({
          sql: `SELECT order_id, tracking_code
                FROM appmax_csv_codes
                WHERE order_id IN (${placeholders})`,
          args: slice
        })
      ]);

      for (const r of shipRes.rows) {
        const oid = r.gateway_order_id ? String(r.gateway_order_id).trim() : '';
        const code = String(r.tracking_code || '').trim();
        if (!oid || !code) continue;
        const rawEmail = String(r.customer_email || '').trim();
        existingInPanel[oid] = {
          trackingCode: code,
          customerName: String(r.customer_name || ''),
          customerEmail: rawEmail === 'cliente@comprador.com' ? '' : rawEmail,
          customerDocument: r.customer_document
            ? String(r.customer_document).replace(/\D/g, '')
            : '',
          productsSummary: String(r.products_summary || ''),
          currentStatus: String(r.current_status || ''),
          orderCreatedAt: String(r.effective_order_date || ''),
          appmaxSynced: String(r.appmax_sync_status || '') === 'SYNCED'
        };
      }

      for (const r of csvRes.rows) {
        const oid = String(r.order_id || '').trim();
        const code = String(r.tracking_code || '').trim();
        if (oid && code) {
          existingCsvOnly[oid] = code;
        }
      }
    }

    if (action === 'CHECK_DUPLICATES') {
      return NextResponse.json({
        ok: true,
        existingInPanel,
        existingCsvOnly
      });
    }

    // action === 'GENERATE_CSV_ONLY': generate codes ONLY for IDs that don't have one yet, without inserting shipments into the panel!
    const countryCode = normalizeCountryCode(body.countryCode, 'AR');
    const nowIso = new Date().toISOString();

    const codeMap: Record<
      string,
      {
        code: string;
        customerName: string;
        customerEmail: string;
        customerDocument: string;
        productsSummary: string;
        currentStatus: string;
        orderCreatedAt: string;
        appmaxSynced: boolean;
        source: 'PANEL' | 'CSV_CACHE' | 'NEW_CSV_ONLY';
      }
    > = {};

    // Also pull already-used codes in appmax_csv_codes check when generating new codes
    let generatedNewCount = 0;

    for (const oid of uniqueIds) {
      if (existingInPanel[oid]) {
        codeMap[oid] = {
          code: existingInPanel[oid].trackingCode,
          customerName: existingInPanel[oid].customerName,
          customerEmail: existingInPanel[oid].customerEmail,
          customerDocument: existingInPanel[oid].customerDocument,
          productsSummary: existingInPanel[oid].productsSummary,
          currentStatus: existingInPanel[oid].currentStatus,
          orderCreatedAt: existingInPanel[oid].orderCreatedAt,
          appmaxSynced: existingInPanel[oid].appmaxSynced,
          source: 'PANEL'
        };
        continue;
      }

      if (existingCsvOnly[oid]) {
        codeMap[oid] = {
          code: existingCsvOnly[oid],
          customerName: '',
          customerEmail: '',
          customerDocument: '',
          productsSummary: '',
          currentStatus: '',
          orderCreatedAt: '',
          appmaxSynced: false,
          source: 'CSV_CACHE'
        };
        continue;
      }

      // Generate a unique tracking code that doesn't collide with shipments OR appmax_csv_codes
      let freshCode = await generateUniqueTrackingCode(countryCode);
      for (let attempt = 0; attempt < 10; attempt++) {
        const clash = await db.execute({
          sql: 'SELECT order_id FROM appmax_csv_codes WHERE tracking_code = ? LIMIT 1',
          args: [freshCode]
        });
        if (clash.rows.length === 0) break;
        freshCode = await generateUniqueTrackingCode(countryCode);
      }

      await db.execute({
        sql: `INSERT OR IGNORE INTO appmax_csv_codes (order_id, tracking_code, country_code, created_at)
              VALUES (?, ?, ?, ?)`,
        args: [oid, freshCode, countryCode, nowIso]
      });

      const savedCheck = await db.execute({
        sql: 'SELECT tracking_code FROM appmax_csv_codes WHERE order_id = ? LIMIT 1',
        args: [oid]
      });
      const finalCode = savedCheck.rows[0]?.tracking_code
        ? String(savedCheck.rows[0].tracking_code)
        : freshCode;

      codeMap[oid] = {
        code: finalCode,
        customerName: '',
        customerEmail: '',
        customerDocument: '',
        productsSummary: '',
        currentStatus: '',
        orderCreatedAt: '',
        appmaxSynced: false,
        source: 'NEW_CSV_ONLY'
      };
      generatedNewCount++;
    }

    return NextResponse.json({
      ok: true,
      generatedNewCount,
      reusedPanelCount: Object.values(codeMap).filter((v) => v.source === 'PANEL').length,
      reusedCsvCacheCount: Object.values(codeMap).filter((v) => v.source === 'CSV_CACHE').length,
      codeMap
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao processar arquivo CSV rápido.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
