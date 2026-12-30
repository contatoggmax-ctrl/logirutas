import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  getPortalSettings,
  listAppmaxAccounts,
  listShopifyStores
} from '@/lib/db/queries';
import { STATUS_METADATA } from '@/lib/constants/statuses';
import { dateBoundaryToUtcIso } from '@/lib/utils/dates';
import { ensureShipmentHasActiveMovement } from '@/lib/automation/engine';
import { ShipmentStatus } from '@/lib/types';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get('scope') || 'APPMAX_ALL';
    const syncFilter = searchParams.get('syncStatus') || 'ALL';
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';
    const search = (searchParams.get('search') || '').trim();

    const [db, settings, appmaxAccounts, shopifyStores] = await Promise.all([
      getDb(),
      getPortalSettings(),
      listAppmaxAccounts(),
      listShopifyStores()
    ]);

    const realShopifyStores = shopifyStores.filter(
      (s) => !s.accessToken.startsWith('shpat_demo')
    );

    const proto =
      req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      req.headers.get('host') ||
      '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;
    const basePortalUrl =
      settings.publicBaseUrl === 'https://logirutas.com' &&
      origin.includes('.vercel.app')
        ? origin
        : (settings.publicBaseUrl || origin).replace(/\/$/, '');

    const clauses: string[] = ["s.id NOT LIKE 'ship-demo-%'"];
    const args: (string | number)[] = [];

    if (scope === 'APPMAX_ALL') {
      clauses.push(
        "((s.gateway_order_id IS NOT NULL AND s.gateway_order_id != '') OR s.appmax_account_id IS NOT NULL)"
      );
    } else if (scope.startsWith('APPMAX:')) {
      const accId = scope.slice('APPMAX:'.length);
      clauses.push('s.appmax_account_id = ?');
      args.push(accId);
    } else if (scope.startsWith('SHOPIFY:')) {
      const stId = scope.slice('SHOPIFY:'.length);
      clauses.push('s.shopify_store_id = ?');
      args.push(stId);
    } else {
      // ALL_OPERATIONS (Appmax + Real Shopify + Manual)
      clauses.push(
        "(s.shopify_store_id IS NULL OR st.access_token IS NULL OR st.access_token NOT LIKE 'shpat_demo%')"
      );
    }

    if (syncFilter === 'SYNCED') {
      clauses.push("s.appmax_sync_status = 'SYNCED'");
    } else if (syncFilter === 'PENDING') {
      clauses.push(
        "(s.appmax_sync_status IS NULL OR s.appmax_sync_status != 'SYNCED')"
      );
    }

    const fromIso = dateBoundaryToUtcIso(dateFrom, false);
    if (fromIso) {
      clauses.push('COALESCE(s.order_created_at, s.created_at) >= ?');
      args.push(fromIso);
    }
    const toIso = dateBoundaryToUtcIso(dateTo, true);
    if (toIso) {
      clauses.push('COALESCE(s.order_created_at, s.created_at) <= ?');
      args.push(toIso);
    }

    if (search) {
      const term = `%${search.replace(/^#/, '').toLowerCase()}%`;
      clauses.push(
        "(LOWER(s.tracking_code) LIKE ? OR LOWER(s.customer_name) LIKE ? OR LOWER(s.customer_email) LIKE ? OR LOWER(COALESCE(s.gateway_order_id, '')) LIKE ? OR LOWER(COALESCE(s.shopify_order_number, '')) LIKE ?)"
      );
      args.push(term, term, term, term, term);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

    // Ensure active movement on any PREPARING shipments in this audit scope first (up to 60 per load)
    const prepCheck = await db.execute({
      sql: `SELECT s.id
            FROM shipments s
            LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
            ${whereSql} AND s.current_status = 'PREPARING'
            ORDER BY COALESCE(s.order_created_at, s.created_at) DESC
            LIMIT 60`,
      args
    });
    for (const pr of prepCheck.rows) {
      await ensureShipmentHasActiveMovement(String(pr.id)).catch(() => {});
    }

    const res = await db.execute({
      sql: `SELECT
              s.*,
              st.store_label AS shopify_store_label,
              aa.account_label AS appmax_account_label,
              aa.merchant_name AS appmax_merchant_name,
              aa.merchant_id AS appmax_merchant_id,
              (
                SELECT GROUP_CONCAT(
                  si.quantity || 'x ' || si.product_name_es_snapshot ||
                  COALESCE(' (' || NULLIF(si.variant_label, '') || ')', ''),
                  ' | '
                )
                FROM shipment_items si
                WHERE si.shipment_id = s.id
              ) AS products_summary,
              (
                SELECT te.title_es
                FROM tracking_events te
                WHERE te.shipment_id = s.id
                ORDER BY te.occurred_at DESC, te.created_at DESC
                LIMIT 1
              ) AS last_event_title,
              (
                SELECT te.location_label
                FROM tracking_events te
                WHERE te.shipment_id = s.id
                ORDER BY te.occurred_at DESC, te.created_at DESC
                LIMIT 1
              ) AS last_event_location,
              (
                SELECT te.occurred_at
                FROM tracking_events te
                WHERE te.shipment_id = s.id
                ORDER BY te.occurred_at DESC, te.created_at DESC
                LIMIT 1
              ) AS last_event_at
            FROM shipments s
            LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
            LEFT JOIN appmax_accounts aa ON aa.id = s.appmax_account_id
            ${whereSql}
            ORDER BY COALESCE(s.order_created_at, s.created_at) DESC, s.created_at DESC
            LIMIT 3000`,
      args
    });

    let syncedAppmax = 0;
    let inTransitOrDispatched = 0;
    let delivered = 0;
    let minOrderDate: string | null = null;
    let maxOrderDate: string | null = null;
    const countriesSet = new Set<string>();

    const rows = res.rows.map((r) => {
      const code = String(r.tracking_code || '').trim();
      const statusCode = (String(r.current_status || 'DISPATCHED') as ShipmentStatus);
      const stMeta = STATUS_METADATA[statusCode] || STATUS_METADATA.DISPATCHED;
      const orderDateIso = String(r.order_created_at || r.created_at || '');

      if (orderDateIso) {
        if (!minOrderDate || orderDateIso < minOrderDate) minOrderDate = orderDateIso;
        if (!maxOrderDate || orderDateIso > maxOrderDate) maxOrderDate = orderDateIso;
      }

      const isAppmaxSynced = String(r.appmax_sync_status || '') === 'SYNCED';
      if (isAppmaxSynced) syncedAppmax++;
      if (statusCode === 'DELIVERED') {
        delivered++;
      } else {
        inTransitOrDispatched++;
      }

      const country = String(r.country_code || 'AR');
      countriesSet.add(country);

      const rawEmail = String(r.customer_email || '').trim();
      const cleanEmail = rawEmail === 'cliente@comprador.com' ? '' : rawEmail;
      const rawName = String(r.customer_name || '').trim();

      const appmaxStoreTitle = r.appmax_merchant_name
        ? `${r.appmax_merchant_name}${r.appmax_merchant_id ? ` (#${r.appmax_merchant_id})` : ''}`
        : r.appmax_account_label
          ? String(r.appmax_account_label)
          : null;
      const shopifyTitle = r.shopify_store_label ? String(r.shopify_store_label) : null;
      const storeOrigin =
        [appmaxStoreTitle, shopifyTitle].filter(Boolean).join(' · ') ||
        'Operação Consolidada Appmax';

      const gatewayId = r.gateway_order_id ? String(r.gateway_order_id).trim() : '';
      const shopifyNum = r.shopify_order_number
        ? String(r.shopify_order_number).trim()
        : '';

      const city = String(r.city || '').trim();
      const state = String(r.state || '').trim();
      const cityState =
        city && city !== 'Capital'
          ? [city, state].filter(Boolean).join(' / ')
          : state || country;

      const addrParts = [
        r.address_line1 && String(r.address_line1) !== 'Dirección confirmada en pedido'
          ? String(r.address_line1)
          : '',
        r.neighborhood && String(r.neighborhood) !== 'Centro'
          ? String(r.neighborhood)
          : '',
        r.postal_code ? `CP ${r.postal_code}` : ''
      ].filter(Boolean);

      return {
        id: String(r.id),
        gatewayOrderId: gatewayId,
        shopifyOrderNumber: shopifyNum,
        displayOrderId: gatewayId ? `#${gatewayId}` : shopifyNum || '—',
        storeOrigin,
        orderDateIso,
        customerName: rawName,
        customerEmail: cleanEmail,
        customerPhone: r.customer_phone ? String(r.customer_phone) : '',
        customerDocument: r.customer_document
          ? String(r.customer_document).replace(/\D/g, '')
          : '',
        productsSummary: String(r.products_summary || 'Produto de Pedido Online'),
        countryCode: country,
        destinationSummary: `${cityState} (${country})`,
        fullAddress: addrParts.join(', '),
        trackingCode: code,
        trackingUrl: `${basePortalUrl}/track/${code}`,
        statusCode,
        statusPt: stMeta.shortPt,
        statusEs: stMeta.badgeEs,
        appmaxSynced: isAppmaxSynced,
        lastEventTitle: r.last_event_title
          ? String(r.last_event_title)
          : stMeta.labelEs,
        lastEventLocation: r.last_event_location
          ? String(r.last_event_location)
          : country,
        lastEventAtIso: r.last_event_at ? String(r.last_event_at) : orderDateIso
      };
    });

    return NextResponse.json({
      ok: true,
      generatedAtIso: new Date().toISOString(),
      portalUrl: basePortalUrl,
      brandName: settings.brandName || 'LogiRutas',
      logoUrl: settings.logoUrl || '/logo-logirutas.png',
      accounts: appmaxAccounts.map((a) => ({
        id: a.id,
        label: a.merchantName
          ? `${a.merchantName} (#${a.merchantId || '?'})`
          : a.accountLabel
      })),
      shopifyStores: realShopifyStores.map((s) => ({
        id: s.id,
        label: s.storeLabel
      })),
      summary: {
        totalOrders: rows.length,
        syncedAppmax,
        inTransitOrDispatched,
        delivered,
        minOrderDate,
        maxOrderDate,
        countries: Array.from(countriesSet)
      },
      rows
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Erro ao gerar relatório consolidado de auditoria.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
