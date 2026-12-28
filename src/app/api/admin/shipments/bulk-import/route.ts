import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  generateUniqueTrackingCode,
  getProductById,
  getShippingModelById,
  getShopifyStoreById
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { buildStatusTemplateEs } from '@/lib/constants/statuses';
import { calculateEstimatedDelivery } from '@/lib/utils/dates';
import { scheduleHybridAutoEvents } from '@/lib/automation/engine';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';
import { pushExistingShipmentTrackingToAppmax } from '@/lib/appmax/sync';

interface BulkOrderInput {
  orderNumber?: string;
  gatewayOrderId?: string | null;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string | null;
  customerDocument?: string | null;
  addressLine1?: string;
  addressLine2?: string | null;
  neighborhood?: string;
  city?: string;
  state?: string;
  postalCode?: string | null;
  countryCode?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();

    const orders: BulkOrderInput[] = Array.isArray(body.orders) ? body.orders : [];
    if (orders.length === 0) {
      return NextResponse.json(
        { error: 'Nenhum pedido válido enviado para importação.' },
        { status: 400 }
      );
    }

    const shopifyStoreIdRaw = body.shopifyStoreId ? String(body.shopifyStoreId).trim() : '';
    const linkedStore =
      shopifyStoreIdRaw && shopifyStoreIdRaw !== 'ALL' && shopifyStoreIdRaw !== 'MANUAL'
        ? await getShopifyStoreById(shopifyStoreIdRaw)
        : null;

    const chosenProductId =
      body.productId && body.productId !== 'NONE' && body.productId !== 'KEEP'
        ? String(body.productId).trim()
        : linkedStore?.defaultProductId || null;

    let productObj = chosenProductId ? await getProductById(chosenProductId) : null;
    if (!productObj && body.customProductNameEs && String(body.customProductNameEs).trim()) {
      const customName = String(body.customProductNameEs).trim();
      const customImg = body.customProductImageUrl
        ? String(body.customProductImageUrl).trim() || null
        : null;
      const newProdId = createUuid();
      const prodNow = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO products (
          id, shopify_store_id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
          variants_json, is_active, created_at, updated_at
        ) VALUES (?, NULL, NULL, ?, ?, NULL, ?, '[]', 1, ?, ?)`,
        args: [newProdId, customName, customName, customImg, prodNow, prodNow]
      });
      productObj = await getProductById(newProdId);
    }

    const variantLabel = body.variantLabel
      ? String(body.variantLabel).trim() || null
      : linkedStore?.defaultVariantLabel || productObj?.variants[0] || null;

    const shippingModelId =
      (body.shippingModelId && String(body.shippingModelId).trim()) ||
      linkedStore?.defaultShippingModelId ||
      'sla-express-24-48';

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
        : Boolean(linkedStore?.defaultPartnerHandoff || model.partnerHandoffDefault);

    const absentRetryEnabled =
      typeof body.absentRetryEnabled === 'boolean'
        ? body.absentRetryEnabled
        : Boolean(linkedStore?.defaultAbsentRetry || model.absentRetryDefault);

    const autoProgression = body.autoProgression !== false;
    const sendEmailsNow = body.sendEmails === true;
    const pushToAppmaxNow = body.pushToAppmax === true;
    const origin = new URL(req.url).origin;

    const createdResults: Array<{
      shipmentId: string;
      trackingCode: string;
      orderNumber: string;
      customerName: string;
      emailSent: boolean;
    }> = [];
    let skippedDuplicates = 0;

    for (const raw of orders) {
      const customerName = String(raw.customerName || '').trim();
      const customerEmail = String(raw.customerEmail || '').trim().toLowerCase();
      if (!customerName && !customerEmail) continue;

      const gwId = raw.gatewayOrderId ? String(raw.gatewayOrderId).trim().replace(/^#/, '') : null;

      // Prevent importing duplicate Appmax gateway order ID if already present
      if (gwId) {
        const dup = await db.execute({
          sql: 'SELECT id FROM shipments WHERE gateway_order_id = ? LIMIT 1',
          args: [gwId]
        });
        if (dup.rows.length > 0) {
          skippedDuplicates++;
          continue;
        }
      }

      const countryCode = normalizeCountryCode(
        raw.countryCode,
        linkedStore?.defaultCountry || 'AR'
      );
      const trackingCode = await generateUniqueTrackingCode(countryCode);
      const nowIso = new Date().toISOString();
      const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(nowIso, model, {
        partnerHandoffEnabled,
        absentRetryEnabled
      });

      const shipmentId = createUuid();
      const city = String(raw.city || 'Capital').trim();
      const state = String(raw.state || countryCode).trim();
      const neighborhood = String(raw.neighborhood || city).trim();
      const addressLine1 = String(raw.addressLine1 || 'Dirección confirmada en pedido').trim();
      const addressLine2 = raw.addressLine2 ? String(raw.addressLine2).trim() : null;
      const postalCode = raw.postalCode ? String(raw.postalCode).trim() : null;
      const customerPhone = raw.customerPhone ? String(raw.customerPhone).trim() : null;
      const customerDocument = raw.customerDocument
        ? String(raw.customerDocument).replace(/\D/g, '') || String(raw.customerDocument).trim()
        : null;
      const orderNumLabel =
        raw.orderNumber?.trim() || (gwId ? `#${gwId}` : null);

      await db.execute({
        sql: `INSERT INTO shipments (
          id, tracking_code, country_code, shopify_store_id, shopify_order_id, shopify_order_number,
          shopify_sync_status, shopify_sync_error, shopify_fulfillment_id, customer_name, customer_email,
          customer_phone, customer_document, gateway_order_id, address_line1, address_line2, neighborhood, city, state, postal_code,
          shipping_model_id, current_status, auto_progression, partner_handoff_enabled, absent_retry_enabled,
          estimated_min, estimated_max, internal_notes, created_at, updated_at, delivered_at
        ) VALUES (?, ?, ?, ?, NULL, ?, 'MANUAL', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        args: [
          shipmentId,
          trackingCode,
          countryCode,
          linkedStore?.id || null,
          orderNumLabel,
          customerName || 'Cliente',
          customerEmail || 'cliente@comprador.com',
          customerPhone,
          customerDocument,
          gwId,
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
          `Importação automática via texto/Appmax${orderNumLabel ? ` (${orderNumLabel})` : ''}.`,
          nowIso,
          nowIso
        ]
      });

      const prodNameEs = productObj?.nameEs || 'Producto de Pedido Online';
      const prodImage = productObj?.imageUrl || null;
      await db.execute({
        sql: `INSERT INTO shipment_items (
          id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
        ) VALUES (?, ?, ?, ?, ?, ?, 1)`,
        args: [
          createUuid(),
          shipmentId,
          productObj?.id || null,
          prodNameEs,
          prodImage,
          variantLabel
        ]
      });

      const tpl = buildStatusTemplateEs('PREPARING', {
        countryCode,
        city,
        state,
        neighborhood
      });

      await db.execute({
        sql: `INSERT INTO tracking_events (
          id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
        ) VALUES (?, ?, 'PREPARING', ?, ?, ?, 'SYSTEM', ?, ?)`,
        args: [
          createUuid(),
          shipmentId,
          tpl.titleEs,
          tpl.descriptionEs,
          tpl.locationLabel,
          nowIso,
          nowIso
        ]
      });

      if (autoProgression) {
        await scheduleHybridAutoEvents(shipmentId, nowIso);
      }

      let emailSent = false;
      if (sendEmailsNow && customerEmail && customerEmail !== 'cliente@comprador.com') {
        const mailRes = await sendShipmentUpdateEmail({
          shipmentId,
          statusCode: 'PREPARING',
          eventTitleEs: tpl.titleEs,
          eventDescriptionEs: tpl.descriptionEs,
          eventLocation: tpl.locationLabel,
          isInitialCreate: true,
          fallbackOrigin: origin
        }).catch(() => ({ sent: false }));
        emailSent = Boolean(mailRes?.sent);
      }

      if (pushToAppmaxNow && gwId) {
        await pushExistingShipmentTrackingToAppmax(shipmentId).catch(() => null);
      }

      createdResults.push({
        shipmentId,
        trackingCode,
        orderNumber: orderNumLabel || trackingCode,
        customerName: customerName || 'Cliente',
        emailSent
      });
    }

    return NextResponse.json({
      ok: true,
      importedCount: createdResults.length,
      skippedDuplicates,
      created: createdResults
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro na importação em massa.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
