import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import {
  generateUniqueTrackingCode,
  getPortalSettings,
  getProductById,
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
  fetchShopifyGrantedScopes,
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
  cancelled_at?: string | null;
  fulfillment_status?: string | null;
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
  note?: string | null;
  tags?: string | null;
  note_attributes?: Array<{ name?: string; value?: string | number | null }>;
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

  if (store.defaultShippingModelId) {
    const def = allModels.find((m) => m.id === store.defaultShippingModelId);
    if (def) return def.id;
  }

  if (lowerTitle.includes('24') || lowerTitle.includes('48') || lowerTitle.includes('express') || lowerTitle.includes('rápid')) {
    const exp = allModels.find((m) => m.isExpress);
    if (exp) return exp.id;
  }
  if (lowerTitle.includes('15') || lowerTitle.includes('internacional')) {
    const ext = allModels.find((m) => m.maxValue >= 12);
    if (ext) return ext.id;
  }

  return allModels[0]?.id || 'sla-express-24-48';
}

export async function importShopifyOrderPayload(
  store: ShopifyStore,
  order: ShopifyOrderPayload,
  imageCache?: Map<string, string | null>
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
  const partnerHandoffEnabled = Boolean(store.defaultPartnerHandoff || model.partnerHandoffDefault);
  const absentRetryEnabled = Boolean(store.defaultAbsentRetry || model.absentRetryDefault);
  const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(nowIso, model, {
    partnerHandoffEnabled,
    absentRetryEnabled
  });

  const shipmentId = crypto.randomUUID();
  const orderNumberLabel =
    order.name || (order.order_number ? `#${order.order_number}` : `#${shopifyOrderId.slice(-4)}`);

  // Extract CPF/document and Appmax transaction/order ID if injected by Appmax Shopify checkout
  let customerDocument: string | null = null;
  let gatewayOrderId: string | null = null;
  for (const attr of order.note_attributes || []) {
    const k = String(attr.name || '').toLowerCase();
    const v = String(attr.value ?? '').trim();
    if (!v) continue;
    if (!customerDocument && (k.includes('cpf') || k.includes('cnpj') || k.includes('doc') || k.includes('tax'))) {
      const digits = v.replace(/\D/g, '');
      if (digits.length >= 7) customerDocument = digits;
    }
    if (!gatewayOrderId && (k.includes('appmax') || k === 'order_id' || k === 'gateway_order_id' || k === 'transaction_id')) {
      gatewayOrderId = v.replace(/^#/, '').trim();
    }
  }
  if (!customerDocument && addr.company) {
    const digits = String(addr.company).replace(/\D/g, '');
    if (digits.length === 11 || digits.length === 14) {
      customerDocument = digits;
    }
  }
  if (!gatewayOrderId && order.note) {
    const m = order.note.match(/appmax[^0-9]*([0-9]{5,14})/i);
    if (m?.[1]) gatewayOrderId = m[1];
  }

  await db.execute({
    sql: `INSERT INTO shipments (
      id, tracking_code, country_code, shopify_store_id, shopify_order_id, shopify_order_number,
      shopify_sync_status, shopify_sync_error, shopify_fulfillment_id, customer_name, customer_email,
      customer_phone, customer_document, gateway_order_id, address_line1, address_line2, neighborhood, city, state, postal_code,
      shipping_model_id, current_status, auto_progression, partner_handoff_enabled, absent_retry_enabled,
      estimated_min, estimated_max, internal_notes, order_created_at, created_at, updated_at, delivered_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', 1, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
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
      customerDocument,
      gatewayOrderId,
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
      orderCreatedIso,
      nowIso,
      nowIso
    ]
  });

  // Check if this store has a preset default product configured for all incoming orders
  const presetProduct = store.defaultProductId
    ? await getProductById(store.defaultProductId)
    : null;

  // Upsert / attach line items & catalog products
  const lineItems = order.line_items && order.line_items.length > 0
    ? order.line_items
    : [{ title: 'Producto de Pedido Online', quantity: 1 }];

  if (presetProduct) {
    const totalQty = lineItems.reduce((acc, li) => acc + Math.max(1, Number(li.quantity || 1)), 0);
    const chosenVariant =
      store.defaultVariantLabel ||
      lineItems[0]?.variant_title ||
      presetProduct.variants[0] ||
      null;

    await db.execute({
      sql: `INSERT INTO shipment_items (
        id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        shipmentId,
        presetProduct.id,
        presetProduct.nameEs,
        presetProduct.imageUrl,
        chosenVariant,
        totalQty || 1
      ]
    });
  } else {
    for (const li of lineItems) {
      const shopifyProdId = li.product_id ? String(li.product_id) : null;
      const prodTitle = li.title || 'Producto';
      let productId: string | null = null;
      let imageUrl: string | null = li.image_url || null;

      if (shopifyProdId) {
        const foundProd = await db.execute({
          sql: `SELECT id, image_url, shopify_store_id FROM products WHERE shopify_product_id = ? LIMIT 1`,
          args: [shopifyProdId]
        });
        if (foundProd.rows.length > 0) {
          productId = String(foundProd.rows[0].id);
          imageUrl = imageUrl || (foundProd.rows[0].image_url ? String(foundProd.rows[0].image_url) : null);
          if (!foundProd.rows[0].shopify_store_id) {
            await db.execute({
              sql: `UPDATE products SET shopify_store_id = ?, image_url = COALESCE(?, image_url) WHERE id = ?`,
              args: [store.id, imageUrl, productId]
            });
          }
        } else {
          if (!imageUrl) {
            if (imageCache && imageCache.has(shopifyProdId)) {
              imageUrl = imageCache.get(shopifyProdId) || null;
            } else {
              imageUrl = await fetchShopifyProductPrimaryImage(store, shopifyProdId);
              if (imageCache) imageCache.set(shopifyProdId, imageUrl);
            }
          }
          productId = crypto.randomUUID();
          await db.execute({
            sql: `INSERT INTO products (
              id, shopify_store_id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
              variants_json, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
            args: [
              productId,
              store.id,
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

interface GraphQLAddressNode {
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  address1?: string | null;
  address2?: string | null;
  company?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
  countryCodeV2?: string | null;
  zip?: string | null;
  phone?: string | null;
}

function mapGraphQLAddress(a?: GraphQLAddressNode | null): ShopifyAddressPayload | null {
  if (!a) return null;
  return {
    name: a.name || undefined,
    first_name: a.firstName || undefined,
    last_name: a.lastName || undefined,
    address1: a.address1 || undefined,
    address2: a.address2 || null,
    company: a.company || null,
    city: a.city || undefined,
    province: a.province || undefined,
    country: a.country || undefined,
    country_code: a.countryCodeV2 || undefined,
    zip: a.zip || undefined,
    phone: a.phone || undefined
  };
}

function formatProtectedCustomerDataError(rawMsg: string): Error | null {
  const lower = rawMsg.toLowerCase();
  if (
    lower.includes('protected customer data') ||
    lower.includes('not approved to access the order') ||
    lower.includes('not approved to access the customer') ||
    lower.includes('not approved to access rest endpoints')
  ) {
    return new Error(
      'Falta liberar os dados de clientes ("Protected customer data") deste app na Shopify: abra dev.shopify.com → Apps → selecione o app desta loja → Settings → Access requests → Protected customer data access → Manage → ative o Level 1 e no Level 2 marque Name, Email, Phone e Address → Salve (liberação imediata).'
    );
  }
  return null;
}

async function fetchUnfulfilledOrdersViaGraphQL(
  store: ShopifyStore
): Promise<{ orders: ShopifyOrderPayload[] | null; gqlError?: string }> {
  // Keep single-page static query cost strictly under Shopify's 1,000-point max limit (~660 pts/page)
  // and paginate up to 12 pages (240 unfulfilled/partial orders) so modern apps never fall back to blocked REST /orders.json.
  const query = `
    query UnfulfilledOrders($cursor: String) {
      orders(
        first: 20
        after: $cursor
        query: "(fulfillment_status:unfulfilled OR fulfillment_status:partial) -status:cancelled"
        sortKey: CREATED_AT
        reverse: true
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          legacyResourceId
          name
          createdAt
          cancelledAt
          email
          phone
          note
          customAttributes {
            key
            value
          }
          shippingAddress {
            name
            firstName
            lastName
            address1
            address2
            company
            city
            province
            country
            countryCodeV2
            zip
            phone
          }
          billingAddress {
            name
            firstName
            lastName
            address1
            address2
            company
            city
            province
            country
            countryCodeV2
            zip
            phone
          }
          shippingLines(first: 1) {
            nodes {
              title
              code
            }
          }
          lineItems(first: 8) {
            nodes {
              title
              variantTitle
              quantity
              sku
              image {
                url
              }
              product {
                legacyResourceId
              }
            }
          }
        }
      }
    }
  `;

  try {
    const collected: ShopifyOrderPayload[] = [];
    let cursor: string | null = null;
    const MAX_PAGES = 12;

    for (let page = 0; page < MAX_PAGES; page++) {
      const gqlRes: {
        data?: {
          orders?: {
            pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
            nodes?: Array<{
              legacyResourceId: string;
              name?: string;
              createdAt?: string;
              cancelledAt?: string | null;
              email?: string | null;
              phone?: string | null;
              note?: string | null;
              customAttributes?: Array<{ key?: string; value?: string | null }>;
              shippingAddress?: GraphQLAddressNode | null;
              billingAddress?: GraphQLAddressNode | null;
              shippingLines?: { nodes?: Array<{ title?: string; code?: string }> };
              lineItems?: {
                nodes?: Array<{
                  title?: string;
                  variantTitle?: string | null;
                  quantity?: number;
                  sku?: string | null;
                  image?: { url?: string | null } | null;
                  product?: { legacyResourceId?: string | null } | null;
                }>;
              };
            }>;
          };
        };
        errors?: Array<{ message?: string; path?: Array<string | number> }>;
      } = await shopifyAdminFetch(store, '/graphql.json', {
        method: 'POST',
        body: JSON.stringify({ query, variables: { cursor } })
      });

      const pcdBlockingErr = (gqlRes.errors || []).find((e) => {
        const m = (e.message || '').toLowerCase();
        const pathStr = (e.path || []).join('.');
        const isCriticalField =
          !e.path ||
          e.path.length <= 1 ||
          pathStr.includes('shippingAddress') ||
          pathStr.includes('email');
        return (
          isCriticalField &&
          (m.includes('protected customer data') || m.includes('not approved to access'))
        );
      });

      if (pcdBlockingErr) {
        return { orders: null, gqlError: pcdBlockingErr.message || 'Protected customer data blocked' };
      }

      if (!gqlRes.data?.orders?.nodes) {
        const errText = (gqlRes.errors || [])
          .map((e) => e.message || '')
          .filter(Boolean)
          .join('; ');
        if (page === 0) {
          return { orders: null, gqlError: errText || undefined };
        }
        break;
      }

      const mappedPage = gqlRes.data.orders.nodes
        .filter((n) => !n.cancelledAt)
        .map((n) => ({
          id: n.legacyResourceId,
          name: n.name,
          email: n.email || null,
          phone: n.phone || null,
          note: n.note || null,
          note_attributes: (n.customAttributes || []).map((ca) => ({
            name: ca.key,
            value: ca.value
          })),
          created_at: n.createdAt,
          shipping_address: mapGraphQLAddress(n.shippingAddress),
          billing_address: mapGraphQLAddress(n.billingAddress),
          shipping_lines: n.shippingLines?.nodes || [],
          line_items: (n.lineItems?.nodes || []).map((li) => ({
            product_id: li.product?.legacyResourceId || null,
            title: li.title || 'Producto',
            variant_title: li.variantTitle || null,
            sku: li.sku || null,
            quantity: li.quantity || 1,
            image_url: li.image?.url || null
          }))
        }));

      collected.push(...mappedPage);

      const pageInfo = gqlRes.data.orders.pageInfo;
      if (!pageInfo?.hasNextPage || !pageInfo.endCursor) {
        break;
      }
      cursor = pageInfo.endCursor;
    }

    return { orders: collected };
  } catch (err) {
    return {
      orders: null,
      gqlError: err instanceof Error ? err.message : undefined
    };
  }
}

export async function syncRecentOrdersFromShopify(
  storeId: string
): Promise<{
  imported: number;
  skipped: number;
  failed: number;
  totalFound: number;
  firstError?: string;
  mode: 'LIVE' | 'DEMO';
}> {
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
      failed: 0,
      totalFound: 1,
      mode: 'DEMO'
    };
  }

  // 1. Primary fast fetch via Shopify GraphQL Admin API (paginated under 1,000 cost limit; required on post-Dec-2026 apps where REST /orders.json is blocked)
  const mergedById = new Map<string, ShopifyOrderPayload>();
  const gqlResult = await fetchUnfulfilledOrdersViaGraphQL(store);

  if (gqlResult.orders !== null) {
    for (const o of gqlResult.orders) {
      mergedById.set(String(o.id), o);
    }
  } else {
    if (gqlResult.gqlError) {
      const pcdFormatted = formatProtectedCustomerDataError(gqlResult.gqlError);
      if (pcdFormatted) throw pcdFormatted;
    }

    // 2. Fallback to REST /orders.json ONLY if GraphQL itself failed (never when GraphQL succeeded with 0 or 1 order)
    try {
      const restData = await shopifyAdminFetch<{ orders: ShopifyOrderPayload[] }>(
        store,
        '/orders.json?status=any&limit=250'
      );
      for (const o of restData.orders || []) {
        const isCancelled = Boolean(o.cancelled_at);
        const fs = (o.fulfillment_status || '').toLowerCase();
        const isUnfulfilledOrPartial =
          !fs || fs === 'partial' || fs === 'unshipped' || fs === 'unfulfilled';
        if (!isCancelled && isUnfulfilledOrPartial && !mergedById.has(String(o.id))) {
          mergedById.set(String(o.id), o);
        }
      }
    } catch (err) {
      const restMsg = err instanceof Error ? err.message : String(err);
      const combinedMsg = [gqlResult.gqlError, restMsg].filter(Boolean).join(' | ');
      const pcdFormatted = formatProtectedCustomerDataError(combinedMsg);
      if (pcdFormatted) throw pcdFormatted;
      throw new Error(combinedMsg || restMsg);
    }
  }

  const allUnfulfilled = Array.from(mergedById.values());
  const imageCache = new Map<string, string | null>();

  let imported = 0;
  let skipped = 0;
  let failed = 0;
  let firstError: string | undefined;

  for (const order of allUnfulfilled) {
    try {
      const res = await importShopifyOrderPayload(store, order, imageCache);
      if (res.created) imported++;
      else skipped++;
    } catch (err) {
      failed++;
      if (!firstError) {
        firstError = err instanceof Error ? err.message : 'Erro ao importar pedido';
      }
    }
  }

  await db.execute({
    sql: `UPDATE shopify_stores SET last_sync_at = ? WHERE id = ?`,
    args: [nowIso, store.id]
  });

  return {
    imported,
    skipped,
    failed,
    totalFound: allUnfulfilled.length,
    firstError,
    mode: 'LIVE'
  };
}

export async function syncProductsCatalogFromShopify(
  storeId: string
): Promise<{ imported: number; updated: number; totalFound: number; mode: 'LIVE' | 'DEMO' }> {
  const store = await getShopifyStoreById(storeId);
  if (!store) throw new Error('Loja Shopify não encontrada.');

  const db = await getDb();
  const nowIso = new Date().toISOString();

  if (isDemoToken(store.accessToken)) {
    return { imported: 0, updated: 0, totalFound: 0, mode: 'DEMO' };
  }

  interface CatalogItem {
    shopifyProductId: string;
    title: string;
    sku: string | null;
    imageUrl: string | null;
    variants: string[];
  }

  const catalogItems: CatalogItem[] = [];

  try {
    let cursor: string | null = null;
    for (let page = 0; page < 5; page++) {
      const gqlRes: {
        data?: {
          products?: {
            pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
            nodes?: Array<{
              legacyResourceId: string;
              title: string;
              featuredMedia?: { preview?: { image?: { url?: string | null } | null } | null } | null;
              variants?: {
                nodes?: Array<{ title?: string | null; sku?: string | null }>;
              };
            }>;
          };
        };
      } = await shopifyAdminFetch(store, '/graphql.json', {
        method: 'POST',
        body: JSON.stringify({
          query: `
            query StoreProducts($cursor: String) {
              products(first: 30, after: $cursor, query: "status:active", sortKey: UPDATED_AT, reverse: true) {
                pageInfo {
                  hasNextPage
                  endCursor
                }
                nodes {
                  legacyResourceId
                  title
                  featuredMedia {
                    preview {
                      image {
                        url
                      }
                    }
                  }
                  variants(first: 10) {
                    nodes {
                      title
                      sku
                    }
                  }
                }
              }
            }
          `,
          variables: { cursor }
        })
      });

      const nodes = gqlRes.data?.products?.nodes;
      if (!nodes) break;

      for (const p of nodes) {
        const vars = (p.variants?.nodes || [])
          .map((v) => v.title || '')
          .filter((t) => t && t !== 'Default Title');
        const firstSku = p.variants?.nodes?.find((v) => v.sku)?.sku || null;
        catalogItems.push({
          shopifyProductId: String(p.legacyResourceId),
          title: p.title,
          sku: firstSku,
          imageUrl: p.featuredMedia?.preview?.image?.url || null,
          variants: vars
        });
      }

      const pageInfo = gqlRes.data?.products?.pageInfo;
      if (!pageInfo?.hasNextPage || !pageInfo.endCursor) break;
      cursor = pageInfo.endCursor;
    }
  } catch {
    // Fallback to REST /products.json
  }

  if (catalogItems.length === 0) {
    const restRes = await shopifyAdminFetch<{
      products?: Array<{
        id: number | string;
        title: string;
        image?: { src?: string | null } | null;
        variants?: Array<{ title?: string | null; sku?: string | null }>;
      }>;
    }>(store, '/products.json?status=active&limit=250');

    for (const p of restRes.products || []) {
      const vars = (p.variants || [])
        .map((v) => v.title || '')
        .filter((t) => t && t !== 'Default Title');
      const firstSku = p.variants?.find((v) => v.sku)?.sku || null;
      catalogItems.push({
        shopifyProductId: String(p.id),
        title: p.title,
        sku: firstSku,
        imageUrl: p.image?.src || null,
        variants: vars
      });
    }
  }

  let imported = 0;
  let updated = 0;

  for (const item of catalogItems) {
    const existing = await db.execute({
      sql: 'SELECT id FROM products WHERE shopify_product_id = ? LIMIT 1',
      args: [item.shopifyProductId]
    });

    if (existing.rows.length > 0) {
      await db.execute({
        sql: `UPDATE products
              SET shopify_store_id = ?,
                  name_es = ?,
                  sku = COALESCE(?, sku),
                  image_url = COALESCE(?, image_url),
                  variants_json = ?,
                  is_active = 1,
                  updated_at = ?
              WHERE id = ?`,
        args: [
          store.id,
          item.title,
          item.sku,
          item.imageUrl,
          JSON.stringify(item.variants),
          nowIso,
          String(existing.rows[0].id)
        ]
      });
      updated++;
    } else {
      await db.execute({
        sql: `INSERT INTO products (
          id, shopify_store_id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
          variants_json, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        args: [
          crypto.randomUUID(),
          store.id,
          item.shopifyProductId,
          item.title,
          `[${store.storeLabel}] ${item.title}`,
          item.sku,
          item.imageUrl,
          JSON.stringify(item.variants),
          nowIso,
          nowIso
        ]
      });
      imported++;
    }
  }

  return { imported, updated, totalFound: catalogItems.length, mode: 'LIVE' };
}

/**
 * Semi-Automatic Approval:
 * Pushes tracking_number + tracking_url (/track/{code}) to Shopify's Fulfillment Orders API
 * (via GraphQL fulfillmentCreate + automatic ON_HOLD release + REST fallback) and starts
 * the Hybrid Auto-Progression schedule.
 */
export async function approveAndPushFulfillmentToShopify(
  shipmentId: string,
  originBaseUrl: string,
  forceLocalOnly = false
): Promise<{ ok: boolean; mode: 'LIVE' | 'DEMO' | 'MANUAL'; trackingUrl: string; scheduledSteps: number }> {
  const db = await getDb();
  const shipment = await getShipmentById(shipmentId);
  if (!shipment) throw new Error('Rastreio não encontrado.');

  const settings = await getPortalSettings();
  const configuredBase = (settings.publicBaseUrl || '').trim().replace(/\/$/, '');
  const cleanOrigin = (originBaseUrl || '').trim().replace(/\/$/, '');
  const effectiveBase =
    configuredBase && !configuredBase.includes('.vercel.app') && !configuredBase.includes('localhost:')
      ? configuredBase === 'https://logirutas.com'
        ? 'https://www.logirutas.com'
        : configuredBase
      : cleanOrigin && !cleanOrigin.includes('.vercel.app') && !cleanOrigin.includes('localhost:')
        ? cleanOrigin
        : 'https://www.logirutas.com';

  const trackingUrl = `${effectiveBase}/track/${shipment.trackingCode}`;
  const nowIso = new Date().toISOString();

  if (forceLocalOnly || !shipment.shopifyStoreId || !shipment.shopifyOrderId) {
    await db.execute({
      sql: `UPDATE shipments
            SET shopify_sync_status = 'SYNCED',
                shopify_sync_error = NULL,
                shopify_fulfillment_id = COALESCE(shopify_fulfillment_id, ?),
                updated_at = ?
            WHERE id = ?`,
      args: [`local_${Date.now()}`, nowIso, shipment.id]
    });
    const scheduledSteps = await scheduleHybridAutoEvents(shipment.id, nowIso);
    await sendShipmentUpdateEmail({
      shipmentId: shipment.id,
      statusCode: shipment.currentStatus,
      isInitialCreate: true,
      fallbackOrigin: effectiveBase
    }).catch(() => {});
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
    let fulfillmentId = '';
    const gqlOrderGid = String(shipment.shopifyOrderId).startsWith('gid://')
      ? String(shipment.shopifyOrderId)
      : `gid://shopify/Order/${shipment.shopifyOrderId}`;

    // 1. Primary modern GraphQL FulfillmentOrders + ON_HOLD release + 3PL relocation + per-location fulfillmentCreate
    try {
      const foQueryRes = await shopifyAdminFetch<{
        data?: {
          order?: {
            displayFulfillmentStatus?: string;
            fulfillmentOrders?: {
              nodes?: Array<{
                id: string;
                status: string;
                requestStatus?: string;
                assignedLocation?: {
                  location?: {
                    id?: string;
                    isFulfillmentService?: boolean;
                  } | null;
                } | null;
              }>;
            };
          } | null;
          locations?: {
            nodes?: Array<{
              id: string;
              isActive?: boolean;
              fulfillsOnlineOrders?: boolean;
              fulfillmentService?: { id?: string } | null;
            }>;
          };
        };
        errors?: Array<{ message?: string }>;
      }>(store, '/graphql.json', {
        method: 'POST',
        body: JSON.stringify({
          query: `
            query GetOrderFulfillmentOrders($id: ID!) {
              order(id: $id) {
                displayFulfillmentStatus
                fulfillmentOrders(first: 15) {
                  nodes {
                    id
                    status
                    requestStatus
                  }
                }
              }
            }
          `,
          variables: { id: gqlOrderGid }
        })
      });

      if (foQueryRes.errors && foQueryRes.errors.length > 0 && !foQueryRes.data?.order) {
        throw new Error(foQueryRes.errors.map((e) => e.message).join('; '));
      }

      const orderNode = foQueryRes.data?.order;
      if (!orderNode) {
        throw new Error(`Pedido ${shipment.shopifyOrderNumber || shipment.shopifyOrderId} não encontrado nesta loja Shopify.`);
      }

      const foNodes = orderNode.fulfillmentOrders?.nodes || [];

      if (orderNode.displayFulfillmentStatus === 'FULFILLED') {
        fulfillmentId = `already_fulfilled_${Date.now()}`;
      } else if (foNodes.length === 0) {
        // Shopify GraphQL silently returns [] when *_fulfillment_orders scopes are missing on the token!
        throw new Error('EMPTY_FULFILLMENT_ORDERS');
      } else {
        for (const fo of foNodes) {
          const st = (fo.status || '').toUpperCase();
          if (st === 'ON_HOLD') {
            await shopifyAdminFetch(store, '/graphql.json', {
              method: 'POST',
              body: JSON.stringify({
                query: `
                  mutation ReleaseHold($id: ID!) {
                    fulfillmentOrderReleaseHold(id: $id) {
                      fulfillmentOrder { id status }
                    }
                  }
                `,
                variables: { id: fo.id }
              })
            }).catch(() => {});
          }
        }

        const fulfillable = foNodes.filter((fo) => {
          const st = (fo.status || '').toUpperCase();
          return st === 'OPEN' || st === 'IN_PROGRESS' || st === 'ON_HOLD' || st === 'SCHEDULED';
        });

        if (fulfillable.length === 0) {
          throw new Error(
            `Nenhuma ordem de processamento aberta na Shopify (status atual: ${orderNode.displayFulfillmentStatus || 'fechado'}).`
          );
        }

        const runCreateMutation = async (targetFoId: string) =>
          shopifyAdminFetch<{
            data?: {
              fulfillmentCreate?: {
                fulfillment?: { id: string; status?: string } | null;
                userErrors?: Array<{ field?: string[]; message: string }>;
              };
            };
            errors?: Array<{ message?: string }>;
          }>(store, '/graphql.json', {
            method: 'POST',
            body: JSON.stringify({
              query: `
                mutation CreateFulfillment($fulfillment: FulfillmentInput!) {
                  fulfillmentCreate(fulfillment: $fulfillment) {
                    fulfillment {
                      id
                      status
                    }
                    userErrors {
                      field
                      message
                    }
                  }
                }
              `,
              variables: {
                fulfillment: {
                  notifyCustomer: true,
                  trackingInfo: {
                    company: settings.brandName,
                    number: shipment.trackingCode,
                    url: trackingUrl
                  },
                  lineItemsByFulfillmentOrder: [{ fulfillmentOrderId: targetFoId }]
                }
              }
            })
          });

        for (const fo of fulfillable) {
          let createGql = await runCreateMutation(fo.id);

          if (createGql.errors && createGql.errors.length > 0 && !createGql.data?.fulfillmentCreate) {
            throw new Error(createGql.errors.map((e) => e.message).join('; '));
          }

          let createdId = createGql.data?.fulfillmentCreate?.fulfillment?.id;
          let userErrors = createGql.data?.fulfillmentCreate?.userErrors || [];

          // If assigned to a 3rd-party fulfillment service app (Dropi/DSers/AutoDS), try moving to merchant location first
          if (!createdId && userErrors.length > 0) {
            const errMsg = userErrors.map((e) => e.message).join('; ');
            if (
              errMsg.toLowerCase().includes('fulfillment service') ||
              errMsg.toLowerCase().includes('assigned') ||
              errMsg.toLowerCase().includes('request')
            ) {
              const locRes = await shopifyAdminFetch<{
                locations?: Array<{ id: number; active?: boolean; legacy?: boolean }>;
              }>(store, '/locations.json').catch(() => null);
              const merchantLoc = (locRes?.locations || []).find((l) => l.active && !l.legacy);
              if (merchantLoc) {
                const moveRes = await shopifyAdminFetch<{
                  data?: {
                    fulfillmentOrderMove?: {
                      movedFulfillmentOrder?: { id: string } | null;
                    };
                  };
                }>(store, '/graphql.json', {
                  method: 'POST',
                  body: JSON.stringify({
                    query: `
                      mutation MoveToMerchant($id: ID!, $newLocationId: ID!) {
                        fulfillmentOrderMove(id: $id, newLocationId: $newLocationId) {
                          movedFulfillmentOrder { id }
                          userErrors { message }
                        }
                      }
                    `,
                    variables: {
                      id: fo.id,
                      newLocationId: `gid://shopify/Location/${merchantLoc.id}`
                    }
                  })
                }).catch(() => null);

                const movedId = moveRes?.data?.fulfillmentOrderMove?.movedFulfillmentOrder?.id;
                if (movedId) {
                  createGql = await runCreateMutation(movedId);
                  createdId = createGql.data?.fulfillmentCreate?.fulfillment?.id;
                  userErrors = createGql.data?.fulfillmentCreate?.userErrors || [];
                }
              }
            }
          }

          if (createdId) {
            fulfillmentId = createdId;
          } else if (userErrors.length > 0 && !fulfillmentId) {
            throw new Error(userErrors.map((e) => e.message).join('; '));
          }
        }
      }
    } catch (gqlErr) {
      // Fallback to REST Fulfillment Orders API per fulfillment_order
      const foData = await shopifyAdminFetch<{
        fulfillment_orders: { id: number; status: string }[];
      }>(store, `/orders/${shipment.shopifyOrderId}/fulfillment_orders.json`).catch(() => {
        throw gqlErr;
      });

      const allRestFos = foData.fulfillment_orders || [];
      const openFos = allRestFos.filter(
        (fo) =>
          fo.status === 'open' ||
          fo.status === 'in_progress' ||
          fo.status === 'scheduled' ||
          fo.status === 'on_hold'
      );

      if (openFos.length === 0) {
        if (allRestFos.length === 0) {
          const granted = await fetchShopifyGrantedScopes(store);
          const needed = [
            'read_merchant_managed_fulfillment_orders',
            'write_merchant_managed_fulfillment_orders',
            'read_fulfillments',
            'write_fulfillments'
          ];
          const missing =
            granted.length > 0 ? needed.filter((sc) => !granted.includes(sc)) : [];

          if (missing.length > 0) {
            throw new Error(
              `Faltam escopos no app desta loja no Dev Dashboard da Shopify: ${missing.join(', ')}. Adicione-os no Dev Dashboard → clique em Release → clique em "Reautorizar OAuth" em /admin/shopify.`
            );
          }

          throw new Error(
            'A Shopify retornou 0 ordens de fulfillment (pedido vinculado a estoque 3PL externo como Dropi/DSers ou sem escopo write_third_party_fulfillment_orders). Adicione os escopos 3PL no Dev Dashboard → Release → Reautorizar OAuth.'
          );
        }
        fulfillmentId = `already_fulfilled_${Date.now()}`;
      } else {
        for (const fo of openFos) {
          const createRes = await shopifyAdminFetch<{ fulfillment?: { id: number } }>(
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
                  line_items_by_fulfillment_order: [{ fulfillment_order_id: fo.id }]
                }
              })
            }
          );
          if (createRes.fulfillment?.id) {
            fulfillmentId = String(createRes.fulfillment.id);
          }
        }
      }
    }

    if (!fulfillmentId) {
      throw new Error(
        'A Shopify não confirmou a criação do fulfillment. Verifique os escopos write_fulfillments e write_merchant_managed_fulfillment_orders no Dev Dashboard e clique em Reautorizar OAuth.'
      );
    }

    // Verify directly on Shopify that the order is now genuinely FULFILLED or PARTIALLY_FULFILLED
    if (!fulfillmentId.startsWith('already_fulfilled_')) {
      const verifyGql = await shopifyAdminFetch<{
        data?: { order?: { displayFulfillmentStatus?: string } | null };
      }>(store, '/graphql.json', {
        method: 'POST',
        body: JSON.stringify({
          query: `query VerifyFulfilled($id: ID!) { order(id: $id) { displayFulfillmentStatus } }`,
          variables: { id: gqlOrderGid }
        })
      }).catch(() => null);

      const verifiedStatus = verifyGql?.data?.order?.displayFulfillmentStatus;
      if (verifiedStatus && verifiedStatus === 'UNFULFILLED') {
        throw new Error(
          `A Shopify manteve o pedido como Não Processado (${verifiedStatus}). Verifique se o pedido possui estoque bloqueado por app 3PL.`
        );
      }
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
      fallbackOrigin: effectiveBase
    }).catch(() => {});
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
