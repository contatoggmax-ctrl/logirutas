import { getDb } from '@/lib/db';
import {
  createUuid,
  generateUniqueTrackingCode,
  getAppmaxAccountById,
  getPortalSettings,
  getProductById,
  getShippingModelById,
  listAppmaxAccounts
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { buildStatusTemplateEs } from '@/lib/constants/statuses';
import { calculateEstimatedDelivery } from '@/lib/utils/dates';
import { scheduleHybridAutoEvents } from '@/lib/automation/engine';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';
import { AppmaxAccount, CountryCode } from '@/lib/types';
import { pushTrackingCodeToAppmax } from './client';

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

export function extractAppmaxOrderPreview(
  rawData: Record<string, unknown>,
  fallbackCountry: CountryCode = 'AR'
) {
  const orderId = pickStr(rawData.id, rawData.order_id, rawData.code);
  const status = pickStr(rawData.status, rawData.order_status) || 'desconhecido';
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
  const city = pickStr(addressObj.city, addressObj.address_city, rawData.city) || 'Capital';
  const state = pickStr(addressObj.state, addressObj.uf, rawData.state, rawData.uf) || fallbackCountry;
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

  const addressSummary = [street ? (num ? `${street}, ${num}` : street) : '', `${city}/${state}`, postcode ? `CP: ${postcode}` : '']
    .filter(Boolean)
    .join(' — ');

  return {
    orderId,
    status,
    customerName,
    customerEmail,
    customerPhone,
    customerDocument,
    countryCode,
    addressSummary,
    productsSummary
  };
}

export async function importAppmaxOrderPayload(
  account: AppmaxAccount,
  rawData: Record<string, unknown>,
  options?: {
    fallbackOrigin?: string;
    forceSendEmail?: boolean;
    forcePushTracking?: boolean;
  }
): Promise<{
  created: boolean;
  shipmentId: string;
  trackingCode: string;
  orderId: string;
  emailSent: boolean;
  appmaxSynced: boolean;
  appmaxError?: string;
}> {
  const db = await getDb();
  const orderId = pickStr(rawData.id, rawData.order_id, rawData.code);
  if (!orderId) {
    throw new Error('Pedido Appmax sem ID identificador.');
  }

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

  // Deduplicate by Appmax gateway_order_id (prevents duplicating orders imported from Shopify or text)
  const existing = await db.execute({
    sql: `SELECT id, tracking_code, appmax_account_id, appmax_sync_status
          FROM shipments
          WHERE gateway_order_id = ?
          LIMIT 1`,
    args: [orderId]
  });

  if (existing.rows.length > 0) {
    const existingId = String(existing.rows[0].id);
    const existingCode = String(existing.rows[0].tracking_code);
    await db
      .execute({
        sql: `UPDATE shipments
              SET appmax_account_id = COALESCE(appmax_account_id, ?),
                  customer_document = COALESCE(customer_document, ?)
              WHERE id = ?`,
        args: [account.id, customerDocument, existingId]
      })
      .catch(() => {});

    return {
      created: false,
      shipmentId: existingId,
      trackingCode: existingCode,
      orderId,
      emailSent: false,
      appmaxSynced: String(existing.rows[0].appmax_sync_status || '') === 'SYNCED'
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

  const countryCode = inferLatamCountry(
    rawCountry,
    `${city} ${state}`,
    customerPhone || '',
    account.defaultCountry
  );
  const trackingCode = await generateUniqueTrackingCode(countryCode);
  const addressLine1 = street
    ? num
      ? `${street}, ${num}`
      : street
    : 'Dirección confirmada en pedido';
  const neighborhood = district || complement || city;

  const shippingModelId = account.defaultShippingModelId || 'sla-express-24-48';
  const model = (await getShippingModelById(shippingModelId)) || {
    unit: 'hours' as const,
    minValue: 24,
    maxValue: 48,
    partnerHandoffDefault: false,
    absentRetryDefault: false
  };

  const nowIso = new Date().toISOString();
  const partnerHandoffEnabled = Boolean(
    account.defaultPartnerHandoff || model.partnerHandoffDefault
  );
  const absentRetryEnabled = Boolean(account.defaultAbsentRetry || model.absentRetryDefault);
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
      estimated_min, estimated_max, internal_notes, created_at, updated_at, delivered_at
    ) VALUES (?, ?, ?, NULL, NULL, ?, 'MANUAL', NULL, NULL, ?, 'PENDING', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', 1, ?, ?, ?, ?, ?, ?, ?, NULL)`,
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
      nowIso,
      nowIso
    ]
  });

  // Attach default product OR extract from Appmax products/bundles
  const presetProduct = account.defaultProductId
    ? await getProductById(account.defaultProductId)
    : null;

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
        account.defaultVariantLabel || presetProduct.variants[0] || null,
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

  await db.execute({
    sql: `INSERT INTO tracking_events (
      id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
    ) VALUES (?, ?, 'PREPARING', ?, ?, ?, 'SYSTEM', ?, ?)`,
    args: [createUuid(), shipmentId, tpl.titleEs, tpl.descriptionEs, tpl.locationLabel, nowIso, nowIso]
  });

  await scheduleHybridAutoEvents(shipmentId, nowIso);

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
  const shouldPush =
    options?.forcePushTracking !== undefined
      ? options.forcePushTracking
      : account.autoPushTracking;

  if (shouldPush) {
    try {
      await pushTrackingCodeToAppmax(account, orderId, trackingCode, settings.brandName);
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
    emailSent,
    appmaxSynced,
    appmaxError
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

  const accountId =
    preferredAccountId || (row.appmax_account_id ? String(row.appmax_account_id) : '');
  let account: AppmaxAccount | null = accountId ? await getAppmaxAccountById(accountId) : null;
  if (!account) {
    const all = await listAppmaxAccounts();
    account = all.find((a) => a.isActive) || null;
  }
  if (!account) {
    throw new Error('Nenhuma conta Appmax configurada em /admin/appmax.');
  }

  const settings = await getPortalSettings();
  try {
    await pushTrackingCodeToAppmax(account, orderId, trackingCode, settings.brandName);
    await db.execute({
      sql: `UPDATE shipments
            SET appmax_account_id = ?, appmax_sync_status = 'SYNCED', appmax_sync_error = NULL, updated_at = ?
            WHERE id = ?`,
      args: [account.id, new Date().toISOString(), shipmentId]
    });
    return { ok: true, orderId, trackingCode };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao enviar rastreio para a Appmax';
    await db.execute({
      sql: `UPDATE shipments
            SET appmax_account_id = ?, appmax_sync_status = 'ERROR', appmax_sync_error = ?, updated_at = ?
            WHERE id = ?`,
      args: [account.id, msg, new Date().toISOString(), shipmentId]
    });
    return { ok: false, orderId, trackingCode, error: msg };
  }
}
