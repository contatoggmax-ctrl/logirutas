import { getDb } from '@/lib/db';
import {
  createUuid,
  generateUniqueTrackingCode,
  getAppmaxAccountById,
  getPortalSettings,
  getProductById,
  getShipmentById,
  getShipmentByTrackingCode,
  getShippingModelById,
  listAppmaxAccounts
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { buildStatusTemplateEs } from '@/lib/constants/statuses';
import { calculateEstimatedDelivery, parseExternalOrderDateToIso } from '@/lib/utils/dates';
import {
  ensureShipmentHasActiveMovement,
  recomputeShipmentEstimatedDates,
  scheduleHybridAutoEvents
} from '@/lib/automation/engine';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';
import { AppmaxAccount, CountryCode, Shipment } from '@/lib/types';
import { fetchAppmaxOrderById, pushTrackingCodeToAppmax } from './client';

function pickStr(...vals: Array<unknown>): string {
  for (const v of vals) {
    if (v !== undefined && v !== null) {
      const s = String(v).trim();
      if (s) return s;
    }
  }
  return '';
}

function inferLatamCountry(
  rawCountry: string,
  stateOrCity: string,
  phone: string,
  fallback: CountryCode
): CountryCode {
  const combined = `${rawCountry} ${stateOrCity}`.toLowerCase();
  if (rawCountry) {
    const norm = normalizeCountryCode(rawCountry, fallback);
    if (norm !== fallback || /^(ar|arg|argentina|mx|mex|mexico|méxico|cl|chl|chile|co|col|colombia|colômbia)$/i.test(rawCountry.trim())) {
      return norm;
    }
  }
  if (/buenos aires|c[oó]rdoba|mendoza|tucum[aá]n|corrientes|salta|neuqu[eé]n|santa fe|argentina/.test(combined)) {
    return 'AR';
  }
  if (/ciudad de m[eé]xico|cdmx|jalisco|monterrey|nuevo le[oó]n|m[eé]xico/.test(combined)) {
    return 'MX';
  }
  if (/santiago|valpara[ií]so|regi[oó]n metropolitana|chile/.test(combined)) {
    return 'CL';
  }
  if (/bogot[aá]|medell[ií]n|antioquia|col[oô]mbia/.test(combined)) {
    return 'CO';
  }
  const cleanPhone = phone.replace(/\s+/g, '');
  if (cleanPhone.startsWith('+54')) return 'AR';
  if (cleanPhone.startsWith('+52')) return 'MX';
  if (cleanPhone.startsWith('+56')) return 'CL';
  if (cleanPhone.startsWith('+57')) return 'CO';
  return fallback;
}

export function extractAppmaxOrderCreatedIso(rawData: Record<string, unknown>): string | null {
  const nestedOrder =
    rawData.order && typeof rawData.order === 'object'
      ? (rawData.order as Record<string, unknown>)
      : {};
  const rawDate = pickStr(
    nestedOrder.created_at,
    nestedOrder.createdAt,
    rawData.created_at,
    rawData.createdAt,
    nestedOrder.order_date,
    rawData.order_date,
    nestedOrder.date,
    rawData.date,
    nestedOrder.paid_at,
    rawData.paid_at,
    nestedOrder.approved_at,
    rawData.approved_at,
    nestedOrder.integrated_at,
    rawData.integrated_at
  );
  return parseExternalOrderDateToIso(rawDate);
}

export function extractAppmaxOrderPreview(
  rawData: Record<string, unknown>,
  fallbackCountry: CountryCode = 'AR'
) {
  // Support both GET /v1/orders/{id} envelope ({ order: { id, status, metadata }, customer: {...} }) and flat webhook payload
  const nestedOrder =
    rawData.order && typeof rawData.order === 'object'
      ? (rawData.order as Record<string, unknown>)
      : {};
  const metadataObj =
    (nestedOrder.metadata && typeof nestedOrder.metadata === 'object'
      ? (nestedOrder.metadata as Record<string, unknown>)
      : null) ||
    (rawData.metadata && typeof rawData.metadata === 'object'
      ? (rawData.metadata as Record<string, unknown>)
      : null) ||
    {};

  const orderId = pickStr(nestedOrder.id, rawData.id, rawData.order_id, rawData.code);
  const status = pickStr(nestedOrder.status, rawData.status, rawData.order_status) || 'desconhecido';
  const shopifyOrderIdFromMeta = pickStr(
    metadataObj.shopify_order_id,
    metadataObj.shopifyOrderId,
    metadataObj.order_id
  );

  const customerObj =
    rawData.customer && typeof rawData.customer === 'object'
      ? (rawData.customer as Record<string, unknown>)
      : {};
  const addressObj =
    (rawData.customer_address && typeof rawData.customer_address === 'object'
      ? (rawData.customer_address as Record<string, unknown>)
      : null) ||
    (rawData.address && typeof rawData.address === 'object'
      ? (rawData.address as Record<string, unknown>)
      : null) ||
    (customerObj.address && typeof customerObj.address === 'object'
      ? (customerObj.address as Record<string, unknown>)
      : null) ||
    {};

  const customerName =
    pickStr(
      customerObj.full_name,
      customerObj.fullname,
      customerObj.name,
      [customerObj.firstname || customerObj.first_name, customerObj.lastname || customerObj.last_name]
        .filter(Boolean)
        .join(' '),
      rawData.customer_name
    ) || 'Cliente Appmax';
  const customerEmail = (
    pickStr(customerObj.email, rawData.customer_email, rawData.email) || 'cliente@comprador.com'
  ).toLowerCase();
  const customerPhone =
    pickStr(customerObj.telephone, customerObj.phone, rawData.customer_telephone, rawData.phone) ||
    null;
  const rawDoc = pickStr(
    customerObj.document_number,
    customerObj.cpf,
    customerObj.document,
    rawData.document_number,
    rawData.cpf
  );
  const customerDocument = rawDoc ? rawDoc.replace(/\D/g, '') || rawDoc : null;

  const street = pickStr(addressObj.street, addressObj.address_street, addressObj.line_1, rawData.street);
  const num = pickStr(addressObj.street_number, addressObj.number, rawData.number);
  const city = pickStr(addressObj.city, addressObj.address_city, rawData.city);
  const state = pickStr(addressObj.state, addressObj.uf, rawData.state, rawData.uf);
  const postcode = pickStr(addressObj.postcode, addressObj.zip_code, rawData.postcode);
  const rawCountry = pickStr(addressObj.country, rawData.country);
  const countryCode = inferLatamCountry(rawCountry, `${city} ${state}`, customerPhone || '', fallbackCountry);

  const rawProducts = Array.isArray(rawData.products)
    ? (rawData.products as Array<Record<string, unknown>>)
    : Array.isArray(rawData.bundles)
      ? (rawData.bundles as Array<Record<string, unknown>>)
      : [];
  const productsSummary =
    rawProducts
      .map((p) => `${Math.max(1, Number(p.qty || p.quantity || 1))}x ${pickStr(p.name, p.title) || 'Produto'}`)
      .join(' | ') || 'Produto padrão';

  const addressSummary =
    [
      street ? (num ? `${street}, ${num}` : street) : '',
      city || state ? `${city || 'Capital'}/${state || countryCode}` : '',
      postcode ? `CP: ${postcode}` : ''
    ]
      .filter(Boolean)
      .join(' — ') || 'Endereço via API / Loja vinculada';

  return {
    orderId,
    status,
    orderCreatedAt: extractAppmaxOrderCreatedIso(rawData),
    shopifyOrderIdFromMeta: shopifyOrderIdFromMeta || null,
    customerName,
    customerEmail,
    customerPhone,
    customerDocument,
    countryCode,
    addressSummary,
    productsSummary
  };
}

export async function findMatchingShipmentForAppmaxPreview(
  preview: ReturnType<typeof extractAppmaxOrderPreview>
): Promise<{
  alreadyImported: boolean;
  existingTrackingCode: string | null;
  matchReason: string | null;
  appmaxSyncStatus: string | null;
}> {
  const db = await getDb();

  if (preview.orderId) {
    const byGw = await db.execute({
      sql: 'SELECT tracking_code, appmax_sync_status FROM shipments WHERE gateway_order_id = ? LIMIT 1',
      args: [preview.orderId]
    });
    if (byGw.rows.length > 0) {
      return {
        alreadyImported: true,
        existingTrackingCode: String(byGw.rows[0].tracking_code),
        matchReason: 'ID Appmax',
        appmaxSyncStatus: byGw.rows[0].appmax_sync_status ? String(byGw.rows[0].appmax_sync_status) : null
      };
    }
  }

  if (preview.shopifyOrderIdFromMeta) {
    const byShop = await db.execute({
      sql: 'SELECT tracking_code, appmax_sync_status FROM shipments WHERE shopify_order_id = ? LIMIT 1',
      args: [preview.shopifyOrderIdFromMeta]
    });
    if (byShop.rows.length > 0) {
      return {
        alreadyImported: true,
        existingTrackingCode: String(byShop.rows[0].tracking_code),
        matchReason: 'Shopify Metadata',
        appmaxSyncStatus: byShop.rows[0].appmax_sync_status ? String(byShop.rows[0].appmax_sync_status) : null
      };
    }
  }

  if (preview.customerEmail && preview.customerEmail !== 'cliente@comprador.com') {
    const byEmail = await db.execute({
      sql: `SELECT tracking_code, appmax_sync_status FROM shipments
            WHERE LOWER(customer_email) = ?
              AND (gateway_order_id IS NULL OR gateway_order_id = '')
              AND id NOT LIKE 'ship-demo-%'
            ORDER BY created_at DESC LIMIT 1`,
      args: [preview.customerEmail]
    });
    if (byEmail.rows.length > 0) {
      return {
        alreadyImported: true,
        existingTrackingCode: String(byEmail.rows[0].tracking_code),
        matchReason: 'E-mail Shopify/Painel',
        appmaxSyncStatus: byEmail.rows[0].appmax_sync_status ? String(byEmail.rows[0].appmax_sync_status) : null
      };
    }
  }

  if (preview.customerDocument) {
    const byDoc = await db.execute({
      sql: `SELECT tracking_code, appmax_sync_status FROM shipments
            WHERE customer_document = ?
              AND (gateway_order_id IS NULL OR gateway_order_id = '')
              AND id NOT LIKE 'ship-demo-%'
            ORDER BY created_at DESC LIMIT 1`,
      args: [preview.customerDocument]
    });
    if (byDoc.rows.length > 0) {
      return {
        alreadyImported: true,
        existingTrackingCode: String(byDoc.rows[0].tracking_code),
        matchReason: 'Documento/CPF',
        appmaxSyncStatus: byDoc.rows[0].appmax_sync_status ? String(byDoc.rows[0].appmax_sync_status) : null
      };
    }
  }

  return {
    alreadyImported: false,
    existingTrackingCode: null,
    matchReason: null,
    appmaxSyncStatus: null
  };
}

export interface AppmaxBatchPresetOverrides {
  countryCode?: CountryCode;
  shippingModelId?: string;
  productId?: string | null;
  variantLabel?: string | null;
  partnerHandoffEnabled?: boolean;
  absentRetryEnabled?: boolean;
  applyPresetsToExisting?: boolean;
}

export function resolvePublicTrackingLink(
  trackingCode: string,
  publicBaseUrl?: string | null,
  fallbackOrigin?: string
): string {
  const cfg = (publicBaseUrl || '').trim();
  const origin = (fallbackOrigin || '').trim();
  const base =
    cfg === 'https://logirutas.com' && origin.includes('.vercel.app')
      ? origin
      : cfg || origin || 'https://logirutas.vercel.app';
  return `${base.replace(/\/$/, '')}/track/${encodeURIComponent(trackingCode)}`;
}

async function resolveOrGenerateTrackingCodeForOrder(
  orderId: string,
  countryCode: CountryCode
): Promise<string> {
  const db = await getDb();
  const cleanId = String(orderId || '').trim().replace(/^#/, '');
  if (cleanId) {
    const cached = await db.execute({
      sql: 'SELECT tracking_code FROM appmax_csv_codes WHERE order_id = ? LIMIT 1',
      args: [cleanId]
    });
    if (cached.rows.length > 0 && cached.rows[0].tracking_code) {
      const candidate = String(cached.rows[0].tracking_code).trim();
      const collision = await db.execute({
        sql: 'SELECT id FROM shipments WHERE tracking_code = ? LIMIT 1',
        args: [candidate]
      });
      if (collision.rows.length === 0) {
        return candidate;
      }
    }
  }

  let freshCode = await generateUniqueTrackingCode(countryCode);
  for (let attempt = 0; attempt < 10; attempt++) {
    const clash = await db.execute({
      sql: 'SELECT order_id FROM appmax_csv_codes WHERE tracking_code = ? LIMIT 1',
      args: [freshCode]
    });
    if (clash.rows.length === 0) break;
    freshCode = await generateUniqueTrackingCode(countryCode);
  }
  return freshCode;
}

export async function importAppmaxOrderPayload(
  account: AppmaxAccount,
  rawData: Record<string, unknown>,
  options?: {
    fallbackOrigin?: string;
    forceSendEmail?: boolean;
    forcePushTracking?: boolean;
    pushValueMode?: 'CODE' | 'LINK';
    presetOverrides?: AppmaxBatchPresetOverrides;
    orderDateHintIso?: string | null;
  }
): Promise<{
  created: boolean;
  linkedExisting?: boolean;
  shipmentId: string;
  trackingCode: string;
  orderId: string;
  orderCreatedAt?: string | null;
  customerName: string;
  customerEmail: string;
  customerDocument: string | null;
  emailSent: boolean;
  appmaxSynced: boolean;
  appmaxError?: string;
}> {
  const db = await getDb();
  const nestedOrder =
    rawData.order && typeof rawData.order === 'object'
      ? (rawData.order as Record<string, unknown>)
      : {};
  const metadataObj =
    (nestedOrder.metadata && typeof nestedOrder.metadata === 'object'
      ? (nestedOrder.metadata as Record<string, unknown>)
      : null) ||
    (rawData.metadata && typeof rawData.metadata === 'object'
      ? (rawData.metadata as Record<string, unknown>)
      : null) ||
    {};

  const orderId = pickStr(nestedOrder.id, rawData.id, rawData.order_id, rawData.code);
  if (!orderId) {
    throw new Error('Pedido Appmax sem ID identificador.');
  }

  const parsedOrderDateIso =
    extractAppmaxOrderCreatedIso(rawData) || options?.orderDateHintIso || null;

  const shopifyOrderIdFromMeta = pickStr(
    metadataObj.shopify_order_id,
    metadataObj.shopifyOrderId
  );

  // Extract customer & nested address cleanly across all Appmax payload shapes
  const customerObj =
    rawData.customer && typeof rawData.customer === 'object'
      ? (rawData.customer as Record<string, unknown>)
      : {};
  const addressObj =
    (rawData.customer_address && typeof rawData.customer_address === 'object'
      ? (rawData.customer_address as Record<string, unknown>)
      : null) ||
    (rawData.address && typeof rawData.address === 'object'
      ? (rawData.address as Record<string, unknown>)
      : null) ||
    (customerObj.address && typeof customerObj.address === 'object'
      ? (customerObj.address as Record<string, unknown>)
      : null) ||
    (rawData.shipping &&
    typeof rawData.shipping === 'object' &&
    (rawData.shipping as Record<string, unknown>).address &&
    typeof (rawData.shipping as Record<string, unknown>).address === 'object'
      ? ((rawData.shipping as Record<string, unknown>).address as Record<string, unknown>)
      : null) ||
    {};

  const customerName =
    pickStr(
      customerObj.full_name,
      customerObj.fullname,
      customerObj.name,
      [customerObj.firstname || customerObj.first_name, customerObj.lastname || customerObj.last_name]
        .filter(Boolean)
        .join(' '),
      rawData.customer_name
    ) || 'Cliente Appmax';

  const customerEmail = (
    pickStr(customerObj.email, rawData.customer_email, rawData.email) || 'cliente@comprador.com'
  ).toLowerCase();

  const customerPhone =
    pickStr(customerObj.telephone, customerObj.phone, rawData.customer_telephone, rawData.phone) ||
    null;

  const rawDoc = pickStr(
    customerObj.document_number,
    customerObj.cpf,
    customerObj.document,
    rawData.document_number,
    rawData.cpf
  );
  const customerDocument = rawDoc ? rawDoc.replace(/\D/g, '') || rawDoc : null;

  const shouldPush =
    options?.forcePushTracking !== undefined
      ? options.forcePushTracking
      : account.autoPushTracking;

  // 1. Smart Cross-Match: find existing shipment by gateway_order_id, metadata.shopify_order_id, customer_email, or customer_document!
  let existingRow: Record<string, unknown> | null = null;

  const byGw = await db.execute({
    sql: `SELECT id, tracking_code, appmax_account_id, appmax_sync_status, customer_name, customer_email, customer_document
          FROM shipments
          WHERE gateway_order_id = ?
          LIMIT 1`,
    args: [orderId]
  });
  if (byGw.rows.length > 0) {
    existingRow = byGw.rows[0] as unknown as Record<string, unknown>;
  }

  if (!existingRow && shopifyOrderIdFromMeta) {
    const byShopId = await db.execute({
      sql: `SELECT id, tracking_code, appmax_account_id, appmax_sync_status, customer_name, customer_email, customer_document
            FROM shipments
            WHERE shopify_order_id = ?
            LIMIT 1`,
      args: [shopifyOrderIdFromMeta]
    });
    if (byShopId.rows.length > 0) {
      existingRow = byShopId.rows[0] as unknown as Record<string, unknown>;
    }
  }

  if (!existingRow && customerEmail && customerEmail !== 'cliente@comprador.com') {
    const byEmail = await db.execute({
      sql: `SELECT id, tracking_code, appmax_account_id, appmax_sync_status, customer_name, customer_email, customer_document
            FROM shipments
            WHERE LOWER(customer_email) = ?
              AND (gateway_order_id IS NULL OR gateway_order_id = '')
              AND id NOT LIKE 'ship-demo-%'
            ORDER BY created_at DESC
            LIMIT 1`,
      args: [customerEmail]
    });
    if (byEmail.rows.length > 0) {
      existingRow = byEmail.rows[0] as unknown as Record<string, unknown>;
    }
  }

  if (!existingRow && customerDocument) {
    const byDoc = await db.execute({
      sql: `SELECT id, tracking_code, appmax_account_id, appmax_sync_status, customer_name, customer_email, customer_document
            FROM shipments
            WHERE customer_document = ?
              AND (gateway_order_id IS NULL OR gateway_order_id = '')
              AND id NOT LIKE 'ship-demo-%'
            ORDER BY created_at DESC
            LIMIT 1`,
      args: [customerDocument]
    });
    if (byDoc.rows.length > 0) {
      existingRow = byDoc.rows[0] as unknown as Record<string, unknown>;
    }
  }

  if (existingRow) {
    const existingId = String(existingRow.id);
    const existingCode = String(existingRow.tracking_code);
    const ov = options?.presetOverrides;

    // Always prefer the real Appmax purchase date when available
    await db
      .execute({
        sql: `UPDATE shipments
              SET gateway_order_id = ?,
                  appmax_account_id = COALESCE(appmax_account_id, ?),
                  customer_document = COALESCE(customer_document, ?),
                  order_created_at = COALESCE(?, order_created_at)
              WHERE id = ?`,
        args: [orderId, account.id, customerDocument, parsedOrderDateIso, existingId]
      })
      .catch(() => {});

    // Optionally apply batch presets (product, shipping model, partner handoff, 3 retries) to existing shipment
    if (ov?.applyPresetsToExisting) {
      const curRes = await db.execute({
        sql: 'SELECT shipping_model_id, partner_handoff_enabled, absent_retry_enabled, auto_progression FROM shipments WHERE id = ?',
        args: [existingId]
      });
      if (curRes.rows.length > 0) {
        const cur = curRes.rows[0];
        const nextModel = ov.shippingModelId || String(cur.shipping_model_id);
        const nextPartner =
          ov.partnerHandoffEnabled !== undefined
            ? ov.partnerHandoffEnabled
            : Number(cur.partner_handoff_enabled || 0) === 1;
        const nextAbsent =
          ov.absentRetryEnabled !== undefined
            ? ov.absentRetryEnabled
            : Number(cur.absent_retry_enabled || 0) === 1;

        await db.execute({
          sql: `UPDATE shipments
                SET shipping_model_id = ?, partner_handoff_enabled = ?, absent_retry_enabled = ?, updated_at = ?
                WHERE id = ?`,
          args: [nextModel, nextPartner ? 1 : 0, nextAbsent ? 1 : 0, new Date().toISOString(), existingId]
        });
        await recomputeShipmentEstimatedDates(existingId);
        if (Number(cur.auto_progression) === 1) {
          await scheduleHybridAutoEvents(existingId).catch(() => {});
        }
      }

      if (ov.productId) {
        const chosenProd = await getProductById(ov.productId);
        if (chosenProd) {
          const itemsRes = await db.execute({
            sql: 'SELECT quantity FROM shipment_items WHERE shipment_id = ?',
            args: [existingId]
          });
          const totalQty =
            itemsRes.rows.reduce((sum, r) => sum + Math.max(1, Number(r.quantity || 1)), 0) || 1;
          await db.execute({
            sql: 'DELETE FROM shipment_items WHERE shipment_id = ?',
            args: [existingId]
          });
          await db.execute({
            sql: `INSERT INTO shipment_items (
              id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [
              createUuid(),
              existingId,
              chosenProd.id,
              chosenProd.nameEs,
              chosenProd.imageUrl,
              ov.variantLabel !== undefined
                ? ov.variantLabel
                : chosenProd.variants[0] || null,
              totalQty
            ]
          });
        }
      }
    }

    let appmaxSynced = String(existingRow.appmax_sync_status || '') === 'SYNCED';
    let appmaxError: string | undefined;

    if (shouldPush && (!appmaxSynced || options?.forcePushTracking)) {
      const settings = await getPortalSettings();
      const valueToSend =
        options?.pushValueMode === 'LINK'
          ? resolvePublicTrackingLink(existingCode, settings.publicBaseUrl, options?.fallbackOrigin)
          : existingCode;
      try {
        await pushTrackingCodeToAppmax(account, orderId, valueToSend, settings.brandName);
        appmaxSynced = true;
        await db.execute({
          sql: `UPDATE shipments
                SET appmax_account_id = ?, appmax_sync_status = 'SYNCED', appmax_sync_error = NULL, updated_at = ?
                WHERE id = ?`,
          args: [account.id, new Date().toISOString(), existingId]
        });
      } catch (err) {
        appmaxError = err instanceof Error ? err.message : 'Erro ao enviar rastreio à Appmax';
        await db.execute({
          sql: `UPDATE shipments
                SET appmax_sync_status = 'ERROR', appmax_sync_error = ?, updated_at = ?
                WHERE id = ?`,
          args: [appmaxError, new Date().toISOString(), existingId]
        });
      }
    }

    const finalName =
      customerName !== 'Cliente Appmax'
        ? customerName
        : String(existingRow.customer_name || customerName);
    const finalEmail =
      customerEmail !== 'cliente@comprador.com'
        ? customerEmail
        : String(existingRow.customer_email || customerEmail);
    const finalDoc =
      customerDocument ||
      (existingRow.customer_document ? String(existingRow.customer_document) : null);

    return {
      created: false,
      linkedExisting: true,
      shipmentId: existingId,
      trackingCode: existingCode,
      orderId,
      customerName: finalName,
      customerEmail: finalEmail,
      customerDocument: finalDoc,
      emailSent: false,
      appmaxSynced,
      appmaxError
    };
  }

  const street = pickStr(
    addressObj.street,
    addressObj.address_street,
    addressObj.line_1,
    rawData.street,
    rawData.address_street
  );
  const num = pickStr(
    addressObj.street_number,
    addressObj.number,
    addressObj.address_street_number,
    rawData.number
  );
  const complement =
    pickStr(
      addressObj.street_complement,
      addressObj.complement,
      addressObj.line_2,
      addressObj.address_street_complement,
      rawData.complement
    ) || null;
  const district = pickStr(
    addressObj.street_district,
    addressObj.district,
    addressObj.neighborhood,
    addressObj.address_street_district,
    rawData.district,
    rawData.neighborhood
  );
  const city =
    pickStr(addressObj.city, addressObj.address_city, rawData.city, rawData.address_city) ||
    'Capital';
  const state =
    pickStr(
      addressObj.state,
      addressObj.uf,
      addressObj.address_state,
      rawData.state,
      rawData.uf
    ) || account.defaultCountry;
  const postalCode =
    pickStr(
      addressObj.postcode,
      addressObj.zip_code,
      addressObj.zipcode,
      rawData.postcode
    ) || null;
  const rawCountry = pickStr(addressObj.country, rawData.country);

  const ov = options?.presetOverrides;
  const countryCode =
    ov?.countryCode ||
    inferLatamCountry(
      rawCountry,
      `${city} ${state}`,
      customerPhone || '',
      account.defaultCountry
    );
  const trackingCode = await resolveOrGenerateTrackingCodeForOrder(orderId, countryCode);
  const addressLine1 = street
    ? num
      ? `${street}, ${num}`
      : street
    : 'Dirección confirmada en pedido';
  const neighborhood = district || complement || city;

  const shippingModelId =
    ov?.shippingModelId || account.defaultShippingModelId || 'sla-express-24-48';
  const model = (await getShippingModelById(shippingModelId)) || {
    unit: 'hours' as const,
    minValue: 24,
    maxValue: 48,
    partnerHandoffDefault: false,
    absentRetryDefault: false
  };

  const nowIso = new Date().toISOString();
  const partnerHandoffEnabled =
    ov?.partnerHandoffEnabled !== undefined
      ? ov.partnerHandoffEnabled
      : Boolean(account.defaultPartnerHandoff || model.partnerHandoffDefault);
  const absentRetryEnabled =
    ov?.absentRetryEnabled !== undefined
      ? ov.absentRetryEnabled
      : Boolean(account.defaultAbsentRetry || model.absentRetryDefault);
  const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(nowIso, model, {
    partnerHandoffEnabled,
    absentRetryEnabled
  });

  const shipmentId = createUuid();
  const orderNumberLabel = `#${orderId}`;

  await db.execute({
    sql: `INSERT INTO shipments (
      id, tracking_code, country_code, shopify_store_id, shopify_order_id, shopify_order_number,
      shopify_sync_status, shopify_sync_error, shopify_fulfillment_id,
      appmax_account_id, appmax_sync_status, appmax_sync_error,
      customer_name, customer_email, customer_phone, customer_document, gateway_order_id,
      address_line1, address_line2, neighborhood, city, state, postal_code,
      shipping_model_id, current_status, auto_progression, partner_handoff_enabled, absent_retry_enabled,
      estimated_min, estimated_max, internal_notes, order_created_at, created_at, updated_at, delivered_at
    ) VALUES (?, ?, ?, NULL, NULL, ?, 'MANUAL', NULL, NULL, ?, 'PENDING', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', 1, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    args: [
      shipmentId,
      trackingCode,
      countryCode,
      orderNumberLabel,
      account.id,
      customerName,
      customerEmail,
      customerPhone,
      customerDocument,
      orderId,
      addressLine1,
      complement,
      neighborhood,
      city,
      state,
      postalCode,
      shippingModelId,
      partnerHandoffEnabled ? 1 : 0,
      absentRetryEnabled ? 1 : 0,
      estimatedMin,
      estimatedMax,
      `Pedido ${orderNumberLabel} recebido direto via API/Webhook Appmax (${account.accountLabel}).`,
      parsedOrderDateIso,
      nowIso,
      nowIso
    ]
  });

  // Attach batch override product, default account product, OR extract from Appmax products/bundles
  const targetPresetProdId =
    ov?.productId !== undefined ? ov.productId : account.defaultProductId;
  const presetProduct = targetPresetProdId ? await getProductById(targetPresetProdId) : null;
  const effectiveVariant =
    ov?.variantLabel !== undefined ? ov.variantLabel : account.defaultVariantLabel;

  const rawProducts = Array.isArray(rawData.products)
    ? (rawData.products as Array<Record<string, unknown>>)
    : Array.isArray(rawData.bundles)
      ? (rawData.bundles as Array<Record<string, unknown>>)
      : Array.isArray(rawData.items)
        ? (rawData.items as Array<Record<string, unknown>>)
        : [];

  if (presetProduct) {
    const totalQty =
      rawProducts.reduce((acc, p) => acc + Math.max(1, Number(p.qty || p.quantity || 1)), 0) || 1;
    await db.execute({
      sql: `INSERT INTO shipment_items (
        id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        createUuid(),
        shipmentId,
        presetProduct.id,
        presetProduct.nameEs,
        presetProduct.imageUrl,
        effectiveVariant || presetProduct.variants[0] || null,
        totalQty
      ]
    });
  } else if (rawProducts.length > 0) {
    for (const item of rawProducts) {
      const itemName = pickStr(item.name, item.title, item.description) || 'Producto';
      const itemQty = Math.max(1, Number(item.qty || item.quantity || 1));
      await db.execute({
        sql: `INSERT INTO shipment_items (
          id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
        ) VALUES (?, ?, NULL, ?, NULL, NULL, ?)`,
        args: [createUuid(), shipmentId, itemName, itemQty]
      });
    }
  } else {
    await db.execute({
      sql: `INSERT INTO shipment_items (
        id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
      ) VALUES (?, ?, NULL, 'Producto de Pedido Online', NULL, NULL, 1)`,
      args: [createUuid(), shipmentId]
    });
  }

  const tpl = buildStatusTemplateEs('PREPARING', {
    countryCode,
    city,
    state,
    neighborhood
  });

  const baseStartIso =
    parsedOrderDateIso && parsedOrderDateIso <= nowIso ? parsedOrderDateIso : nowIso;

  await db.execute({
    sql: `INSERT INTO tracking_events (
      id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
    ) VALUES (?, ?, 'PREPARING', ?, ?, ?, 'SYSTEM', ?, ?)`,
    args: [createUuid(), shipmentId, tpl.titleEs, tpl.descriptionEs, tpl.locationLabel, baseStartIso, nowIso]
  });

  await scheduleHybridAutoEvents(shipmentId, baseStartIso);

  const settings = await getPortalSettings();
  let emailSent = false;
  const shouldSendEmail =
    options?.forceSendEmail !== undefined ? options.forceSendEmail : account.autoSendEmail;

  if (shouldSendEmail && customerEmail && customerEmail !== 'cliente@comprador.com') {
    const mailRes = await sendShipmentUpdateEmail({
      shipmentId,
      statusCode: 'PREPARING',
      eventTitleEs: tpl.titleEs,
      eventDescriptionEs: tpl.descriptionEs,
      eventLocation: tpl.locationLabel,
      isInitialCreate: true,
      fallbackOrigin: options?.fallbackOrigin
    }).catch(() => ({ sent: false }));
    emailSent = Boolean(mailRes?.sent);
  }

  let appmaxSynced = false;
  let appmaxError: string | undefined;

  if (shouldPush) {
    const valueToSend =
      options?.pushValueMode === 'LINK'
        ? resolvePublicTrackingLink(trackingCode, settings.publicBaseUrl, options?.fallbackOrigin)
        : trackingCode;
    try {
      await pushTrackingCodeToAppmax(account, orderId, valueToSend, settings.brandName);
      appmaxSynced = true;
      await db.execute({
        sql: `UPDATE shipments
              SET appmax_sync_status = 'SYNCED', appmax_sync_error = NULL, updated_at = ?
              WHERE id = ?`,
        args: [new Date().toISOString(), shipmentId]
      });
    } catch (err) {
      appmaxError = err instanceof Error ? err.message : 'Erro ao enviar rastreio à Appmax';
      await db.execute({
        sql: `UPDATE shipments
              SET appmax_sync_status = 'ERROR', appmax_sync_error = ?, updated_at = ?
              WHERE id = ?`,
        args: [appmaxError, new Date().toISOString(), shipmentId]
      });
    }
  }

  await db.execute({
    sql: 'UPDATE appmax_accounts SET last_sync_at = ? WHERE id = ?',
    args: [new Date().toISOString(), account.id]
  });

  return {
    created: true,
    shipmentId,
    trackingCode,
    orderId,
    customerName,
    customerEmail,
    customerDocument,
    emailSent,
    appmaxSynced,
    appmaxError
  };
}

export async function ensureOfflineShipmentForAppmaxId(
  rawOrderId: string,
  fallbackAccount: AppmaxAccount | null,
  presetOverrides?: AppmaxBatchPresetOverrides,
  orderDateHintIso?: string | null
): Promise<{
  created: boolean;
  linkedExisting?: boolean;
  shipmentId: string;
  trackingCode: string;
  orderId: string;
  customerName: string;
  customerEmail: string;
  customerDocument: string | null;
  appmaxSynced: boolean;
}> {
  const db = await getDb();
  const orderId = String(rawOrderId).trim().replace(/^#/, '');

  const existingRes = await db.execute({
    sql: `SELECT id, tracking_code, customer_name, customer_email, customer_document, appmax_sync_status
          FROM shipments
          WHERE gateway_order_id = ?
          LIMIT 1`,
    args: [orderId]
  });

  if (existingRes.rows.length > 0) {
    const r = existingRes.rows[0];
    if (orderDateHintIso) {
      await db
        .execute({
          sql: 'UPDATE shipments SET order_created_at = COALESCE(order_created_at, ?) WHERE id = ?',
          args: [orderDateHintIso, String(r.id)]
        })
        .catch(() => {});
    }
    return {
      created: false,
      linkedExisting: true,
      shipmentId: String(r.id),
      trackingCode: String(r.tracking_code),
      orderId,
      customerName: String(r.customer_name || `Pedido #${orderId}`),
      customerEmail: String(r.customer_email || ''),
      customerDocument: r.customer_document ? String(r.customer_document) : null,
      appmaxSynced: String(r.appmax_sync_status || '') === 'SYNCED'
    };
  }

  const countryCode: CountryCode =
    presetOverrides?.countryCode || fallbackAccount?.defaultCountry || 'AR';
  const trackingCode = await resolveOrGenerateTrackingCodeForOrder(orderId, countryCode);
  const shippingModelId =
    presetOverrides?.shippingModelId ||
    fallbackAccount?.defaultShippingModelId ||
    'sla-express-24-48';
  const model = (await getShippingModelById(shippingModelId)) || {
    unit: 'hours' as const,
    minValue: 24,
    maxValue: 48,
    partnerHandoffDefault: false,
    absentRetryDefault: false
  };

  const nowIso = new Date().toISOString();
  const partnerHandoffEnabled =
    presetOverrides?.partnerHandoffEnabled !== undefined
      ? presetOverrides.partnerHandoffEnabled
      : Boolean(fallbackAccount?.defaultPartnerHandoff || model.partnerHandoffDefault);
  const absentRetryEnabled =
    presetOverrides?.absentRetryEnabled !== undefined
      ? presetOverrides.absentRetryEnabled
      : Boolean(fallbackAccount?.defaultAbsentRetry || model.absentRetryDefault);
  const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(nowIso, model, {
    partnerHandoffEnabled,
    absentRetryEnabled
  });

  const shipmentId = createUuid();
  const orderNumberLabel = `#${orderId}`;
  const customerName = `Pedido Appmax #${orderId}`;
  const customerEmail = 'cliente@comprador.com';

  await db.execute({
    sql: `INSERT INTO shipments (
      id, tracking_code, country_code, shopify_store_id, shopify_order_id, shopify_order_number,
      shopify_sync_status, shopify_sync_error, shopify_fulfillment_id,
      appmax_account_id, appmax_sync_status, appmax_sync_error,
      customer_name, customer_email, customer_phone, customer_document, gateway_order_id,
      address_line1, address_line2, neighborhood, city, state, postal_code,
      shipping_model_id, current_status, auto_progression, partner_handoff_enabled, absent_retry_enabled,
      estimated_min, estimated_max, internal_notes, order_created_at, created_at, updated_at, delivered_at
    ) VALUES (?, ?, ?, NULL, NULL, ?, 'MANUAL', NULL, NULL, ?, 'PENDING', NULL, ?, ?, NULL, NULL, ?, 'Dirección confirmada en pedido', NULL, 'Centro', 'Capital', ?, NULL, ?, 'PREPARING', 1, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    args: [
      shipmentId,
      trackingCode,
      countryCode,
      orderNumberLabel,
      fallbackAccount?.id || null,
      customerName,
      customerEmail,
      orderId,
      countryCode,
      shippingModelId,
      partnerHandoffEnabled ? 1 : 0,
      absentRetryEnabled ? 1 : 0,
      estimatedMin,
      estimatedMax,
      `Guia gerada em lote para o pedido Appmax ${orderNumberLabel}.`,
      orderDateHintIso || null,
      nowIso,
      nowIso
    ]
  });

  const targetProdId =
    presetOverrides?.productId !== undefined
      ? presetOverrides.productId
      : fallbackAccount?.defaultProductId;
  const presetProduct = targetProdId ? await getProductById(targetProdId) : null;
  const effectiveVariant =
    presetOverrides?.variantLabel !== undefined
      ? presetOverrides.variantLabel
      : fallbackAccount?.defaultVariantLabel;

  if (presetProduct) {
    await db.execute({
      sql: `INSERT INTO shipment_items (
        id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, 1)`,
      args: [
        createUuid(),
        shipmentId,
        presetProduct.id,
        presetProduct.nameEs,
        presetProduct.imageUrl,
        effectiveVariant || presetProduct.variants[0] || null
      ]
    });
  } else {
    await db.execute({
      sql: `INSERT INTO shipment_items (
        id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
      ) VALUES (?, ?, NULL, 'Producto de Pedido Online', NULL, NULL, 1)`,
      args: [createUuid(), shipmentId]
    });
  }

  const tpl = buildStatusTemplateEs('PREPARING', {
    countryCode,
    city: 'Capital',
    state: countryCode,
    neighborhood: 'Centro'
  });

  const offlineBaseIso =
    orderDateHintIso && orderDateHintIso <= nowIso ? orderDateHintIso : nowIso;

  await db.execute({
    sql: `INSERT INTO tracking_events (
      id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
    ) VALUES (?, ?, 'PREPARING', ?, ?, ?, 'SYSTEM', ?, ?)`,
    args: [createUuid(), shipmentId, tpl.titleEs, tpl.descriptionEs, tpl.locationLabel, offlineBaseIso, nowIso]
  });

  await scheduleHybridAutoEvents(shipmentId, offlineBaseIso);

  return {
    created: true,
    shipmentId,
    trackingCode,
    orderId,
    customerName,
    customerEmail: '',
    customerDocument: null,
    appmaxSynced: false
  };
}

export async function pushExistingShipmentTrackingToAppmax(
  shipmentId: string,
  preferredAccountId?: string
): Promise<{ ok: boolean; orderId: string; trackingCode: string; error?: string }> {
  const db = await getDb();
  const rowRes = await db.execute({
    sql: 'SELECT id, tracking_code, gateway_order_id, appmax_account_id FROM shipments WHERE id = ?',
    args: [shipmentId]
  });
  if (rowRes.rows.length === 0) {
    throw new Error('Rastreio não encontrado.');
  }

  const row = rowRes.rows[0];
  const orderId = row.gateway_order_id ? String(row.gateway_order_id).trim() : '';
  const trackingCode = String(row.tracking_code || '').trim();
  if (!orderId) {
    throw new Error('Este pedido não possui ID Appmax (gateway_order_id) vinculado.');
  }

  const allAccounts = (await listAppmaxAccounts()).filter((a) => a.isActive);
  if (allAccounts.length === 0) {
    throw new Error('Nenhuma conta Appmax configurada em /admin/appmax.');
  }

  const firstId =
    preferredAccountId || (row.appmax_account_id ? String(row.appmax_account_id) : '');
  const orderedAccounts: AppmaxAccount[] = [];
  if (firstId) {
    const first = allAccounts.find((a) => a.id === firstId) || (await getAppmaxAccountById(firstId));
    if (first) orderedAccounts.push(first);
  }
  for (const acc of allAccounts) {
    if (!orderedAccounts.some((x) => x.id === acc.id)) {
      orderedAccounts.push(acc);
    }
  }

  const settings = await getPortalSettings();
  let lastMsg = 'Erro ao enviar rastreio para a Appmax';
  for (const acc of orderedAccounts) {
    try {
      await pushTrackingCodeToAppmax(acc, orderId, trackingCode, settings.brandName);
      await db.execute({
        sql: `UPDATE shipments
              SET appmax_account_id = ?, appmax_sync_status = 'SYNCED', appmax_sync_error = NULL, updated_at = ?
              WHERE id = ?`,
        args: [acc.id, new Date().toISOString(), shipmentId]
      });
      return { ok: true, orderId, trackingCode };
    } catch (err) {
      lastMsg = err instanceof Error ? err.message : 'Erro ao enviar rastreio para a Appmax';
    }
  }

  await db.execute({
    sql: `UPDATE shipments
          SET appmax_sync_status = 'ERROR', appmax_sync_error = ?, updated_at = ?
          WHERE id = ?`,
    args: [lastMsg, new Date().toISOString(), shipmentId]
  });
  return { ok: false, orderId, trackingCode, error: lastMsg };
}

/**
 * Resolves any public tracking code lookup (`/track/[code]` or `/api/track/[code]`):
 *  1. If the shipment exists in `shipments`, ensures active transit movement consistent with its purchase date.
 *  2. If the code was generated via "Apenas Baixar Arquivo CSV" (`appmax_csv_codes`), automatically hydrates it
 *     on-the-fly from the connected Appmax API (or local fallback with realistic transit history) so customers
 *     and Appmax compliance reviewers NEVER encounter "Sin registros / Guía no localizada".
 */
export async function resolvePublicShipmentForTrackingCode(
  rawCode: string
): Promise<Shipment | null> {
  const cleanCode = rawCode.trim().toUpperCase();
  if (!cleanCode) return null;

  const existing = await getShipmentByTrackingCode(cleanCode);
  if (existing) {
    await ensureShipmentHasActiveMovement(existing.id);
    return getShipmentByTrackingCode(cleanCode);
  }

  const db = await getDb();
  const csvCached = await db.execute({
    sql: `SELECT order_id, country_code, created_at
          FROM appmax_csv_codes
          WHERE UPPER(tracking_code) = ?
          LIMIT 1`,
    args: [cleanCode]
  });

  if (csvCached.rows.length === 0) {
    return null;
  }

  const orderId = String(csvCached.rows[0].order_id || '').trim();
  const countryCode = normalizeCountryCode(
    csvCached.rows[0].country_code ? String(csvCached.rows[0].country_code) : 'AR',
    'AR'
  );
  const cachedCreatedAt = csvCached.rows[0].created_at
    ? String(csvCached.rows[0].created_at)
    : null;

  if (!orderId) return null;

  const activeAccounts = (await listAppmaxAccounts()).filter((a) => a.isActive);

  // Probe connected Appmax accounts to hydrate real city/neighborhood, product, and original purchase date
  for (const acc of activeAccounts) {
    try {
      const apiOrder = await fetchAppmaxOrderById(acc, orderId);
      const imported = await importAppmaxOrderPayload(acc, apiOrder, {
        forceSendEmail: false,
        forcePushTracking: false
      });
      await ensureShipmentHasActiveMovement(imported.shipmentId);
      return getShipmentById(imported.shipmentId);
    } catch {
      // Try next account
    }
  }

  // Fallback for orders belonging to an Appmax store without API credentials connected yet
  const fallback = await ensureOfflineShipmentForAppmaxId(
    orderId,
    activeAccounts[0] || null,
    { countryCode },
    cachedCreatedAt
  );
  await ensureShipmentHasActiveMovement(fallback.shipmentId);
  return getShipmentById(fallback.shipmentId);
}
