import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import {
  generateUniqueTrackingCode,
  getPortalSettings,
  getShipmentById,
  getShippingModelById,
  getShopifyStoreById,
  listShippingModels
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { buildStatusTemplateEs } from '@/lib/constants/statuses';
import { calculateEstimatedDelivery } from '@/lib/utils/dates';
import { scheduleHybridAutoEvents } from '@/lib/automation/engine';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';
import {
  fetchShopifyProductPrimaryImage,
  isDemoToken,
  shopifyAdminFetch
} from './client';
import { CountryCode, ShopifyStore } from '@/lib/types';

export interface ShopifyAddressPayload {
  first_name?: string;
  last_name?: string;
  name?: string;
  address1?: string;
  address2?: string | null;
  city?: string;
  province?: string;
  zip?: string;
  country_code?: string;
  country?: string;
  phone?: string;
  company?: string | null;
}

export interface ShopifyLineItemPayload {
  id?: number | string;
  product_id?: number | string | null;
  title?: string;
  variant_title?: string | null;
  sku?: string | null;
  quantity?: number;
  image_url?: string | null;
}

export interface ShopifyOrderPayload {
  id: number | string;
  name?: string;
  order_number?: number | string;
  email?: string | null;
  contact_email?: string | null;
  phone?: string | null;
  created_at?: string;
  customer?: {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
  };
  shipping_address?: ShopifyAddressPayload | null;
  billing_address?: ShopifyAddressPayload | null;
  shipping_lines?: { title?: string; code?: string }[];
  line_items?: ShopifyLineItemPayload[];
}

async function resolveShippingModelForOrder(
  store: ShopifyStore,
  shippingLineTitle: string
): Promise<string> {
  const allModels = await listShippingModels(true);
  const lowerTitle = shippingLineTitle.toLowerCase();

  for (const rule of store.rateMappings || []) {
    if (rule.keyword && lowerTitle.includes(rule.keyword.toLowerCase())) {
      const exists = allModels.find((m) => m.id === rule.shippingModelId);
      if (exists) return exists.id;
    }
  }

  if (lowerTitle.includes('24') || lowerTitle.includes('48') || lowerTitle.includes('express') || lowerTitle.includes('rápid')) {
    const exp = allModels.find((m) => m.isExpress);
    if (exp) return exp.id;
  }
  if (lowerTitle.includes('15') || lowerTitle.includes('internacional')) {
    const ext = allModels.find((m) => m.maxValue >= 12);
    if (ext) return ext.id;
  }

  if (store.defaultShippingModelId) {
    const def = allModels.find((m) => m.id === store.defaultShippingModelId);
    if (def) return def.id;
  }

  return allModels[0]?.id || 'sla-express-24-48';
}

export async function importShopifyOrderPayload(
  store: ShopifyStore,
  order: ShopifyOrderPayload
): Promise<{ created: boolean; shipmentId: string; trackingCode: string }> {
  const db = await getDb();
  const shopifyOrderId = String(order.id);

  // Deduplicate: check if already imported for this store
  const existing = await db.execute({
    sql: `SELECT id, tracking_code FROM shipments WHERE shopify_store_id = ? AND shopify_order_id = ?`,
    args: [store.id, shopifyOrderId]
  });
  if (existing.rows.length > 0) {
    return {
      created: false,
      shipmentId: String(existing.rows[0].id),
      trackingCode: String(existing.rows[0].tracking_code)
    };
  }

  const addr = order.shipping_address || order.billing_address || {};
  const countryCode = normalizeCountryCode(addr.country_code || addr.country, store.defaultCountry);
  const trackingCode = await generateUniqueTrackingCode(countryCode);

  const customerName =
    addr.name ||
    [addr.first_name, addr.last_name].filter(Boolean).join(' ') ||
    [order.customer?.first_name, order.customer?.last_name].filter(Boolean).join(' ') ||
    'Cliente Shopify';

  const customerEmail =
    order.email || order.contact_email || order.customer?.email || 'cliente@comprador.com';
  const customerPhone = addr.phone || order.phone || order.customer?.phone || null;

  // Extract neighborhood if address2 contains Colonia/Comuna/Barrio or fallback to city district
  const addressLine1 = addr.address1 || 'Dirección confirmada en pedido';
  const addressLine2 = addr.address2 || null;
  const city = addr.city || 'Capital';
  const state = addr.province || countryCode;
  const neighborhood = addr.company || addr.address2 || city;
  const postalCode = addr.zip || null;

  const shippingTitle = order.shipping_lines?.[0]?.title || '';
  const shippingModelId = await resolveShippingModelForOrder(store, shippingTitle);
  const model = (await getShippingModelById(shippingModelId)) || {
    unit: 'hours' as const,
    minValue: 24,
    maxValue: 48,
    partnerHandoffDefault: false,
    absentRetryDefault: false
  };

  const nowIso = new Date().toISOString();
  const orderCreatedIso = order.created_at ? new Date(order.created_at).toISOString() : nowIso;
  const partnerHandoffEnabled = Boolean(model.partnerHandoffDefault);
  const absentRetryEnabled = Boolean(model.absentRetryDefault);
  const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(nowIso, model, {
    partnerHandoffEnabled,
    absentRetryEnabled
  });

  const shipmentId = crypto.randomUUID();
  const orderNumberLabel =
    order.name || (order.order_number ? `#${order.order_number}` : `#${shopifyOrderId.slice(-4)}`);

  await db.execute({
    sql: `INSERT INTO shipments (
      id, tracking_code, country_code, shopify_store_id, shopify_order_id, shopify_order_number,
      shopify_sync_status, shopify_sync_error, shopify_fulfillment_id, customer_name, customer_email,
      customer_phone, address_line1, address_line2, neighborhood, city, state, postal_code,
      shipping_model_id, current_status, auto_progression, partner_handoff_enabled, absent_retry_enabled,
      estimated_min, estimated_max, internal_notes, created_at, updated_at, delivered_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', 1, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    args: [
      shipmentId,
      trackingCode,
      countryCode,
      store.id,
      shopifyOrderId,
      orderNumberLabel,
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
      partnerHandoffEnabled ? 1 : 0,
      absentRetryEnabled ? 1 : 0,
      estimatedMin,
      estimatedMax,
      `Pedido ${orderNumberLabel} recebido da loja ${store.storeLabel}${shippingTitle ? ` (Frete Shopify: ${shippingTitle})` : ''}.`,
      nowIso,
      nowIso
    ]
  });

  // Upsert / attach line items & catalog products
  const lineItems = order.line_items && order.line_items.length > 0
    ? order.line_items
    : [{ title: 'Producto de Pedido Online', quantity: 1 }];

  for (const li of lineItems) {
    const shopifyProdId = li.product_id ? String(li.product_id) : null;
    const prodTitle = li.title || 'Producto';
    let productId: string | null = null;
    let imageUrl: string | null = li.image_url || null;

    if (shopifyProdId) {
      const foundProd = await db.execute({
        sql: `SELECT id, image_url FROM products WHERE shopify_product_id = ? LIMIT 1`,
        args: [shopifyProdId]
      });
      if (foundProd.rows.length > 0) {
        productId = String(foundProd.rows[0].id);
        imageUrl = imageUrl || (foundProd.rows[0].image_url ? String(foundProd.rows[0].image_url) : null);
      } else {
        if (!imageUrl) {
          imageUrl = await fetchShopifyProductPrimaryImage(store, shopifyProdId);
        }
        productId = crypto.randomUUID();
        await db.execute({
          sql: `INSERT INTO products (
            id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
            variants_json, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          args: [
            productId,
            shopifyProdId,
            prodTitle,
            `[Shopify] ${prodTitle}`,
            li.sku || null,
            imageUrl,
            JSON.stringify(li.variant_title ? [li.variant_title] : []),
            nowIso,
            nowIso
          ]
        });
      }
    }

    await db.execute({
      sql: `INSERT INTO shipment_items (
        id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        shipmentId,
        productId,
        prodTitle,
        imageUrl,
        li.variant_title || null,
        Number(li.quantity || 1)
      ]
    });
  }

  // Create initial PREPARING timeline event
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
      crypto.randomUUID(),
      shipmentId,
      tpl.titleEs,
      tpl.descriptionEs,
      tpl.locationLabel,
      orderCreatedIso <= nowIso ? nowIso : orderCreatedIso,
      nowIso
    ]
  });

  return { created: true, shipmentId, trackingCode };
}

export async function syncRecentOrdersFromShopify(
  storeId: string
): Promise<{ imported: number; skipped: number; mode: 'LIVE' | 'DEMO' }> {
  const store = await getShopifyStoreById(storeId);
  if (!store) throw new Error('Loja Shopify não encontrada.');

  const db = await getDb();
  const nowIso = new Date().toISOString();

  if (isDemoToken(store.accessToken)) {
    const simOrder = buildSimulatedShopifyOrderPayload(store.defaultCountry);
    const result = await importShopifyOrderPayload(store, simOrder);
    await db.execute({
      sql: `UPDATE shopify_stores SET last_sync_at = ? WHERE id = ?`,
      args: [nowIso, store.id]
    });
    return {
      imported: result.created ? 1 : 0,
      skipped: result.created ? 0 : 1,
      mode: 'DEMO'
    };
  }

  const data = await shopifyAdminFetch<{ orders: ShopifyOrderPayload[] }>(
    store,
    '/orders.json?status=open&fulfillment_status=unfulfilled&limit=50'
  );

  let imported = 0;
  let skipped = 0;
  for (const order of data.orders || []) {
    const res = await importShopifyOrderPayload(store, order);
    if (res.created) imported++;
    else skipped++;
  }

  await db.execute({
    sql: `UPDATE shopify_stores SET last_sync_at = ? WHERE id = ?`,
    args: [nowIso, store.id]
  });

  return { imported, skipped, mode: 'LIVE' };
}

/**
 * Semi-Automatic Approval:
 * Pushes tracking_number + tracking_url (/track/{code}) to Shopify's Fulfillment Orders API
 * (so Shopify triggers its native Shipping Confirmation email to the buyer) and starts
 * the Hybrid Auto-Progression schedule.
 */
export async function approveAndPushFulfillmentToShopify(
  shipmentId: string,
  originBaseUrl: string
): Promise<{ ok: boolean; mode: 'LIVE' | 'DEMO' | 'MANUAL'; trackingUrl: string; scheduledSteps: number }> {
  const db = await getDb();
  const shipment = await getShipmentById(shipmentId);
  if (!shipment) throw new Error('Rastreio não encontrado.');

  const settings = await getPortalSettings();
  const cleanBase = (settings.publicBaseUrl || originBaseUrl || 'http://localhost:3000').replace(/\/$/, '');
  const trackingUrl = `${cleanBase}/track/${shipment.trackingCode}`;
  const nowIso = new Date().toISOString();

  if (!shipment.shopifyStoreId || !shipment.shopifyOrderId) {
    const scheduledSteps = await scheduleHybridAutoEvents(shipment.id, nowIso);
    return { ok: true, mode: 'MANUAL', trackingUrl, scheduledSteps };
  }

  const store = await getShopifyStoreById(shipment.shopifyStoreId);
  if (!store || isDemoToken(store.accessToken)) {
    const demoFulfillmentId = `demo_fulfill_${Date.now()}`;
    await db.execute({
      sql: `UPDATE shipments
            SET shopify_sync_status = 'SYNCED',
                shopify_sync_error = NULL,
                shopify_fulfillment_id = ?,
                updated_at = ?
            WHERE id = ?`,
      args: [demoFulfillmentId, nowIso, shipment.id]
    });
    const scheduledSteps = await scheduleHybridAutoEvents(shipment.id, nowIso);
    return { ok: true, mode: 'DEMO', trackingUrl, scheduledSteps };
  }

  try {
    // 1. Fetch open fulfillment_orders for this Shopify order (modern Shopify API requirement)
    const foData = await shopifyAdminFetch<{
      fulfillment_orders: { id: number; status: string }[];
    }>(store, `/orders/${shipment.shopifyOrderId}/fulfillment_orders.json`);

    const openFos = (foData.fulfillment_orders || []).filter(
      (fo) => fo.status === 'open' || fo.status === 'in_progress'
    );

    let fulfillmentId = `already_fulfilled_${Date.now()}`;

    if (openFos.length > 0) {
      const createRes = await shopifyAdminFetch<{ fulfillment: { id: number } }>(
        store,
        '/fulfillments.json',
        {
          method: 'POST',
          body: JSON.stringify({
            fulfillment: {
              notify_customer: true,
              tracking_info: {
                company: settings.brandName,
                number: shipment.trackingCode,
                url: trackingUrl
              },
              line_items_by_fulfillment_order: openFos.map((fo) => ({
                fulfillment_order_id: fo.id
              }))
            }
          })
        }
      );
      fulfillmentId = String(createRes.fulfillment.id);
    }

    await db.execute({
      sql: `UPDATE shipments
            SET shopify_sync_status = 'SYNCED',
                shopify_sync_error = NULL,
                shopify_fulfillment_id = ?,
                updated_at = ?
            WHERE id = ?`,
      args: [fulfillmentId, nowIso, shipment.id]
    });

    const scheduledSteps = await scheduleHybridAutoEvents(shipment.id, nowIso);
    await sendShipmentUpdateEmail({
      shipmentId: shipment.id,
      statusCode: shipment.currentStatus,
      isInitialCreate: true,
      fallbackOrigin: originBaseUrl
    });
    return { ok: true, mode: 'LIVE', trackingUrl, scheduledSteps };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao comunicar com Shopify';
    await db.execute({
      sql: `UPDATE shipments
            SET shopify_sync_status = 'SYNC_ERROR',
                shopify_sync_error = ?,
                updated_at = ?
            WHERE id = ?`,
      args: [message, nowIso, shipment.id]
    });
    throw err;
  }
}

export function buildSimulatedShopifyOrderPayload(countryCode: CountryCode): ShopifyOrderPayload {
  const randNum = Math.floor(3000 + Math.random() * 6900);
  const samples: Record<CountryCode, Omit<ShopifyOrderPayload, 'id' | 'name' | 'order_number'>> = {
    MX: {
      email: `comprador.mx${randNum}@gmail.com`,
      shipping_address: {
        first_name: 'Alejandro',
        last_name: 'Ramírez Soto',
        address1: 'Calle Durango 245',
        address2: 'Colonia Roma Norte',
        city: 'Ciudad de México',
        province: 'CDMX',
        zip: '06700',
        country_code: 'MX',
        phone: '+525589102344'
      },
      shipping_lines: [{ title: 'Envío Express 24 a 48 horas' }],
      line_items: [
        {
          product_id: `sim_mx_901`,
          title: 'Zapatillas Ortopédicas UltraComfort Pro™',
          variant_title: 'Gris - Talla 40',
          sku: 'SHOE-ORTO-01',
          quantity: 1,
          image_url: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=80'
        }
      ]
    },
    CL: {
      email: `cliente.chile${randNum}@gmail.com`,
      shipping_address: {
        first_name: 'Valentina',
        last_name: 'Muñoz Herrera',
        address1: 'Av. Apoquindo 4501',
        address2: 'Las Condes',
        city: 'Santiago',
        province: 'Región Metropolitana',
        zip: '7550000',
        country_code: 'CL',
        phone: '+56974129088'
      },
      shipping_lines: [{ title: 'Despacho Express 24/48 hrs' }],
      line_items: [
        {
          product_id: `sim_cl_902`,
          title: 'Smartwatch VitalPro Serie 9 Resistente al Agua',
          variant_title: 'Plata Estelar',
          sku: 'WATCH-VP9',
          quantity: 1,
          image_url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80'
        }
      ]
    },
    CO: {
      email: `comprador.col${randNum}@gmail.com`,
      shipping_address: {
        first_name: 'Sebastián',
        last_name: 'Vargas Torres',
        address1: 'Calle 93B # 17-25',
        address2: 'Chicó Norte',
        city: 'Bogotá',
        province: 'Cundinamarca',
        zip: '110221',
        country_code: 'CO',
        phone: '+573108923412'
      },
      shipping_lines: [{ title: 'Envío Prioritario Nacional' }],
      line_items: [
        {
          product_id: `sim_co_903`,
          title: 'Masajeador Cervical Térmico Shiatsu 3D',
          variant_title: 'Edición Bilingüe + Adaptador Auto',
          sku: 'MASS-3D-PRO',
          quantity: 1,
          image_url: 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80'
        }
      ]
    },
    AR: {
      email: `comprador.arg${randNum}@gmail.com`,
      shipping_address: {
        first_name: 'Martín',
        last_name: 'González Acosta',
        address1: 'Av. Cabildo 2040',
        address2: 'Belgrano',
        city: 'Buenos Aires',
        province: 'CABA',
        zip: 'C1428',
        country_code: 'AR',
        phone: '+5491167341209'
      },
      shipping_lines: [{ title: 'Envío Rápido CABA/GBA 24-48hs' }],
      line_items: [
        {
          product_id: `sim_ar_904`,
          title: 'Corrector de Postura Magnético Invisible',
          variant_title: 'Talla L/XL',
          sku: 'POST-MAG-02',
          quantity: 2,
          image_url: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=600&q=80'
        }
      ]
    }
  };

  return {
    id: `${Date.now()}${randNum}`,
    name: `#${randNum}`,
    order_number: randNum,
    created_at: new Date().toISOString(),
    ...samples[countryCode]
  };
}
