import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  generateUniqueTrackingCode,
  getDashboardMetrics,
  getPortalSettings,
  getProductById,
  getShipmentById,
  getShippingModelById,
  listShipments
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { buildStatusTemplateEs } from '@/lib/constants/statuses';
import { calculateEstimatedDelivery } from '@/lib/utils/dates';
import { processDueScheduledEvents, scheduleHybridAutoEvents } from '@/lib/automation/engine';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';

export async function GET(req: NextRequest) {
  try {
    await processDueScheduledEvents();
    const { searchParams } = new URL(req.url);
    const storeFilter = searchParams.get('shopifyStoreId') || undefined;
    const [shipments, metrics, settings] = await Promise.all([
      listShipments({
        search: searchParams.get('search') || undefined,
        country: searchParams.get('country') || undefined,
        status: searchParams.get('status') || undefined,
        shippingModelId: searchParams.get('shippingModelId') || undefined,
        shopifySyncStatus: searchParams.get('shopifySyncStatus') || undefined,
        shopifyStoreId: storeFilter,
        appmaxOnly: searchParams.get('appmaxOnly') === '1',
        appmaxAccountId: searchParams.get('appmaxAccountId') || undefined,
        appmaxSyncStatus: searchParams.get('appmaxSyncStatus') || undefined,
        dateFrom: searchParams.get('dateFrom') || undefined,
        dateTo: searchParams.get('dateTo') || undefined
      }),
      getDashboardMetrics(storeFilter),
      getPortalSettings()
    ]);

    return NextResponse.json({ shipments, metrics, settings });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao listar rastreios.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();

    const countryCode = normalizeCountryCode(body.countryCode, 'MX');
    let trackingCode = String(body.trackingCode || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');

    if (!trackingCode) {
      trackingCode = await generateUniqueTrackingCode(countryCode);
    } else {
      const dup = await db.execute({
        sql: 'SELECT id FROM shipments WHERE UPPER(tracking_code) = ?',
        args: [trackingCode]
      });
      if (dup.rows.length > 0) {
        return NextResponse.json(
          { error: `O código ${trackingCode} já existe. Gere outro ou digite um código diferente.` },
          { status: 409 }
        );
      }
    }

    const customerName = String(body.customerName || '').trim();
    const customerEmail = String(body.customerEmail || '').trim();
    const customerPhone = body.customerPhone ? String(body.customerPhone).trim() : null;
    const addressLine1 = String(body.addressLine1 || '').trim();
    const addressLine2 = body.addressLine2 ? String(body.addressLine2).trim() : null;
    const neighborhood = String(body.neighborhood || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim();
    const postalCode = body.postalCode ? String(body.postalCode).trim() : null;
    const shippingModelId = String(body.shippingModelId || 'sla-express-24-48');
    const autoProgression = body.autoProgression !== false;
    const internalNotes = body.internalNotes ? String(body.internalNotes).trim() : null;

    if (!customerName || !customerEmail || !addressLine1 || !neighborhood || !city || !state) {
      return NextResponse.json(
        { error: 'Preencha todos os campos obrigatórios do cliente e endereço.' },
        { status: 400 }
      );
    }

    const itemsInput: {
      productId?: string;
      customNameEs?: string;
      customImage?: string;
      variantLabel?: string;
      quantity?: number;
    }[] = Array.isArray(body.items) ? body.items : [];

    if (itemsInput.length === 0) {
      return NextResponse.json(
        { error: 'Selecione pelo menos 1 produto para o pedido.' },
        { status: 400 }
      );
    }

    const model = (await getShippingModelById(shippingModelId)) || {
      unit: 'hours' as const,
      minValue: 24,
      maxValue: 48,
      partnerHandoffDefault: false,
      absentRetryDefault: false
    };

    const partnerHandoffEnabled =
      typeof body.partnerHandoffEnabled === 'boolean'
        ? body.partnerHandoffEnabled
        : Boolean(model.partnerHandoffDefault);
    const absentRetryEnabled =
      typeof body.absentRetryEnabled === 'boolean'
        ? body.absentRetryEnabled
        : Boolean(model.absentRetryDefault);

    const nowIso = new Date().toISOString();
    const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(nowIso, model, {
      partnerHandoffEnabled,
      absentRetryEnabled
    });
    const shipmentId = createUuid();

    await db.execute({
      sql: `INSERT INTO shipments (
        id, tracking_code, country_code, shopify_store_id, shopify_order_id, shopify_order_number,
        shopify_sync_status, shopify_sync_error, shopify_fulfillment_id, customer_name, customer_email,
        customer_phone, address_line1, address_line2, neighborhood, city, state, postal_code,
        shipping_model_id, current_status, auto_progression, partner_handoff_enabled, absent_retry_enabled,
        estimated_min, estimated_max, internal_notes, created_at, updated_at, delivered_at
      ) VALUES (?, ?, ?, NULL, NULL, NULL, 'MANUAL', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      args: [
        shipmentId,
        trackingCode,
        countryCode,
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
        autoProgression ? 1 : 0,
        partnerHandoffEnabled ? 1 : 0,
        absentRetryEnabled ? 1 : 0,
        estimatedMin,
        estimatedMax,
        internalNotes,
        nowIso,
        nowIso
      ]
    });

    for (const rawItem of itemsInput) {
      let prodNameEs = rawItem.customNameEs?.trim() || 'Producto';
      let prodImage: string | null = rawItem.customImage?.trim() || null;
      let prodId: string | null = null;

      if (rawItem.productId) {
        const prod = await getProductById(rawItem.productId);
        if (prod) {
          prodId = prod.id;
          prodNameEs = prod.nameEs;
          prodImage = prod.imageUrl;
        }
      }

      await db.execute({
        sql: `INSERT INTO shipment_items (
          id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          createUuid(),
          shipmentId,
          prodId,
          prodNameEs,
          prodImage,
          rawItem.variantLabel ? String(rawItem.variantLabel).trim() : null,
          Math.max(1, Number(rawItem.quantity || 1))
        ]
      });
    }

    const tpl = buildStatusTemplateEs('PREPARING', {
      countryCode,
      city,
      state,
      neighborhood
    });

    await db.execute({
      sql: `INSERT INTO tracking_events (
        id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
      ) VALUES (?, ?, 'PREPARING', ?, ?, ?, 'MANUAL', ?, ?)`,
      args: [createUuid(), shipmentId, tpl.titleEs, tpl.descriptionEs, tpl.locationLabel, nowIso, nowIso]
    });

    if (autoProgression) {
      await scheduleHybridAutoEvents(shipmentId, nowIso);
    }

    const origin = new URL(req.url).origin;
    await sendShipmentUpdateEmail({
      shipmentId,
      statusCode: 'PREPARING',
      eventTitleEs: tpl.titleEs,
      eventDescriptionEs: tpl.descriptionEs,
      eventLocation: tpl.locationLabel,
      isInitialCreate: true,
      fallbackOrigin: origin
    });

    const created = await getShipmentById(shipmentId);
    const settings = await getPortalSettings();

    return NextResponse.json({ ok: true, shipment: created, settings }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao criar rastreio.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
