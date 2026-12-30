import crypto from 'node:crypto';
import { Row } from '@libsql/client';
import { getDb } from './index';
import { COUNTRIES } from '@/lib/constants/countries';
import { dateBoundaryToUtcIso } from '@/lib/utils/dates';
import { resolveEffectivePortalUrl } from '@/lib/utils/url';
import {
  AppmaxAccount,
  AppmaxSyncStatus,
  AutoStepRule,
  CountryCode,
  EmailWorkspaceConfig,
  PortalSettings,
  Product,
  RateMappingRule,
  RefundRequestData,
  ScheduledEvent,
  Shipment,
  ShipmentItem,
  ShipmentStatus,
  ShippingModel,
  ShippingUnit,
  ShopifyStore,
  ShopifySyncStatus,
  TrackingEvent
} from '@/lib/types';

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const DEFAULT_EMAIL_WORKSPACE_CONFIG: EmailWorkspaceConfig = {
  enabled: false,
  smtpHost: 'smtp.gmail.com',
  smtpPort: 465,
  workspaceEmail: '',
  appPassword: '',
  senderName: '',
  bccEmail: '',
  triggers: {
    onShipmentCreated: true,
    onTransitAndPartner: true,
    onOutForDelivery: true,
    onAbsentRetry: true,
    onDelivered: true,
    onRefundUpdate: true
  }
};

export function mapPortalSettings(row: Row): PortalSettings {
  const parsedEmail = parseJsonSafe<Partial<EmailWorkspaceConfig>>(row.email_config_json, {});
  return {
    id: Number(row.id),
    brandName: String(row.brand_name),
    brandSubtitleEs: String(row.brand_subtitle_es),
    publicBaseUrl: resolveEffectivePortalUrl(String(row.public_base_url || '')),
    primaryColor: String(row.primary_color || '#0f172a'),
    logoUrl: row.logo_url ? String(row.logo_url) : '/logo-logirutas.png',
    supportWhatsapp: row.support_whatsapp ? String(row.support_whatsapp) : null,
    supportEmail: row.support_email ? String(row.support_email) : null,
    messageTemplateEs: String(row.message_template_es),
    emailConfig: {
      ...DEFAULT_EMAIL_WORKSPACE_CONFIG,
      ...parsedEmail,
      triggers: {
        ...DEFAULT_EMAIL_WORKSPACE_CONFIG.triggers,
        ...(parsedEmail.triggers || {})
      }
    },
    updatedAt: String(row.updated_at)
  };
}

export function mapShippingModel(row: Row): ShippingModel {
  return {
    id: String(row.id),
    namePt: String(row.name_pt),
    nameEs: String(row.name_es),
    badgeEs: row.badge_es ? String(row.badge_es) : null,
    unit: String(row.unit) as ShippingUnit,
    minValue: Number(row.min_value),
    maxValue: Number(row.max_value),
    isExpress: Number(row.is_express) === 1,
    partnerHandoffDefault: Number(row.partner_handoff_default || 0) === 1,
    absentRetryDefault: Number(row.absent_retry_default || 0) === 1,
    autoRules: parseJsonSafe<AutoStepRule[]>(row.auto_rules_json, []),
    isActive: Number(row.is_active) === 1,
    sortOrder: Number(row.sort_order || 0)
  };
}

export function mapProduct(row: Row): Product {
  return {
    id: String(row.id),
    shopifyStoreId: row.shopify_store_id ? String(row.shopify_store_id) : null,
    shopifyStoreLabel: row.shopify_store_label ? String(row.shopify_store_label) : null,
    shopifyProductId: row.shopify_product_id ? String(row.shopify_product_id) : null,
    nameEs: String(row.name_es),
    internalNamePt: row.internal_name_pt ? String(row.internal_name_pt) : null,
    sku: row.sku ? String(row.sku) : null,
    imageUrl: row.image_url ? String(row.image_url) : null,
    variants: parseJsonSafe<string[]>(row.variants_json, []),
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export function mapShopifyStore(row: Row): ShopifyStore {
  return {
    id: String(row.id),
    storeLabel: String(row.store_label),
    shopDomain: String(row.shop_domain),
    defaultCountry: String(row.default_country) as CountryCode,
    accessToken: String(row.access_token),
    refreshToken: row.refresh_token ? String(row.refresh_token) : null,
    tokenExpiresAt: row.token_expires_at ? String(row.token_expires_at) : null,
    clientId: row.client_id ? String(row.client_id) : null,
    clientSecret: row.client_secret ? String(row.client_secret) : null,
    webhookSecret: String(row.webhook_secret),
    webhooksRegistered: Number(row.webhooks_registered || 0) === 1,
    apiVersion: String(row.api_version || '2025-01'),
    defaultShippingModelId: row.default_shipping_model_id ? String(row.default_shipping_model_id) : null,
    defaultProductId: row.default_product_id ? String(row.default_product_id) : null,
    defaultVariantLabel: row.default_variant_label ? String(row.default_variant_label) : null,
    defaultPartnerHandoff: Number(row.default_partner_handoff || 0) === 1,
    defaultAbsentRetry: Number(row.default_absent_retry || 0) === 1,
    rateMappings: parseJsonSafe<RateMappingRule[]>(row.rate_mappings_json, []),
    isActive: Number(row.is_active) === 1,
    lastSyncAt: row.last_sync_at ? String(row.last_sync_at) : null,
    createdAt: String(row.created_at)
  };
}

export function mapAppmaxAccount(row: Row): AppmaxAccount {
  return {
    id: String(row.id),
    accountLabel: String(row.account_label),
    merchantId: row.merchant_id ? String(row.merchant_id) : null,
    merchantName: row.merchant_name ? String(row.merchant_name) : null,
    clientId: String(row.client_id),
    clientSecret: String(row.client_secret),
    externalId: row.external_id ? String(row.external_id) : null,
    webhookSecret: String(row.webhook_secret || ''),
    environment: row.environment === 'sandbox' ? 'sandbox' : 'production',
    accessToken: row.access_token ? String(row.access_token) : null,
    tokenExpiresAt: row.token_expires_at ? String(row.token_expires_at) : null,
    defaultCountry: (String(row.default_country || 'AR') as CountryCode),
    defaultShippingModelId: row.default_shipping_model_id
      ? String(row.default_shipping_model_id)
      : null,
    defaultProductId: row.default_product_id ? String(row.default_product_id) : null,
    defaultVariantLabel: row.default_variant_label ? String(row.default_variant_label) : null,
    defaultPartnerHandoff: Number(row.default_partner_handoff || 0) === 1,
    defaultAbsentRetry: Number(row.default_absent_retry || 0) === 1,
    autoSendEmail: Number(row.auto_send_email ?? 1) === 1,
    autoPushTracking: Number(row.auto_push_tracking ?? 1) === 1,
    isActive: Number(row.is_active ?? 1) === 1,
    lastSyncAt: row.last_sync_at ? String(row.last_sync_at) : null,
    createdAt: String(row.created_at)
  };
}

export function mapShipmentRow(row: Row): Shipment {
  return {
    id: String(row.id),
    trackingCode: String(row.tracking_code),
    countryCode: String(row.country_code) as CountryCode,
    shopifyStoreId: row.shopify_store_id ? String(row.shopify_store_id) : null,
    shopifyStoreLabel: row.shopify_store_label ? String(row.shopify_store_label) : null,
    shopifyOrderId: row.shopify_order_id ? String(row.shopify_order_id) : null,
    shopifyOrderNumber: row.shopify_order_number ? String(row.shopify_order_number) : null,
    shopifySyncStatus: String(row.shopify_sync_status || 'MANUAL') as ShopifySyncStatus,
    shopifySyncError: row.shopify_sync_error ? String(row.shopify_sync_error) : null,
    shopifyFulfillmentId: row.shopify_fulfillment_id ? String(row.shopify_fulfillment_id) : null,
    appmaxAccountId: row.appmax_account_id ? String(row.appmax_account_id) : null,
    appmaxSyncStatus: row.appmax_sync_status ? (String(row.appmax_sync_status) as AppmaxSyncStatus) : null,
    appmaxSyncError: row.appmax_sync_error ? String(row.appmax_sync_error) : null,
    gatewayOrderId: row.gateway_order_id ? String(row.gateway_order_id) : null,
    customerDocument: row.customer_document ? String(row.customer_document) : null,
    customerName: String(row.customer_name),
    customerEmail: String(row.customer_email),
    customerPhone: row.customer_phone ? String(row.customer_phone) : null,
    addressLine1: String(row.address_line1),
    addressLine2: row.address_line2 ? String(row.address_line2) : null,
    neighborhood: String(row.neighborhood),
    city: String(row.city),
    state: String(row.state),
    postalCode: row.postal_code ? String(row.postal_code) : null,
    shippingModelId: String(row.shipping_model_id),
    currentStatus: String(row.current_status) as ShipmentStatus,
    autoProgression: Number(row.auto_progression) === 1,
    partnerHandoffEnabled: Number(row.partner_handoff_enabled || 0) === 1,
    absentRetryEnabled: Number(row.absent_retry_enabled || 0) === 1,
    nextAttemptAt: row.next_attempt_at ? String(row.next_attempt_at) : null,
    attemptCount: Number(row.attempt_count || 0),
    estimatedMin: String(row.estimated_min),
    estimatedMax: String(row.estimated_max),
    internalNotes: row.internal_notes ? String(row.internal_notes) : null,
    orderCreatedAt: row.order_created_at ? String(row.order_created_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deliveredAt: row.delivered_at ? String(row.delivered_at) : null,
    refundData: parseJsonSafe<RefundRequestData | null>(row.refund_data_json, null)
  };
}

export function mapShipmentItem(row: Row): ShipmentItem {
  return {
    id: String(row.id),
    shipmentId: String(row.shipment_id),
    productId: row.product_id ? String(row.product_id) : null,
    productNameEsSnapshot: String(row.product_name_es_snapshot),
    productImageSnapshot: row.product_image_snapshot ? String(row.product_image_snapshot) : null,
    variantLabel: row.variant_label ? String(row.variant_label) : null,
    quantity: Number(row.quantity || 1)
  };
}

export function mapTrackingEvent(row: Row): TrackingEvent {
  return {
    id: String(row.id),
    shipmentId: String(row.shipment_id),
    statusCode: String(row.status_code) as ShipmentStatus,
    titleEs: String(row.title_es),
    descriptionEs: String(row.description_es),
    locationLabel: String(row.location_label),
    source: (row.source ? String(row.source) : 'MANUAL') as 'AUTO' | 'MANUAL' | 'SYSTEM',
    occurredAt: String(row.occurred_at),
    createdAt: String(row.created_at)
  };
}

export function mapScheduledEvent(row: Row): ScheduledEvent {
  return {
    id: String(row.id),
    shipmentId: String(row.shipment_id),
    statusCode: String(row.status_code) as ShipmentStatus,
    titleEs: String(row.title_es),
    descriptionEs: String(row.description_es),
    locationLabel: String(row.location_label),
    scheduledFor: String(row.scheduled_for),
    state: String(row.state) as 'PENDING' | 'PUBLISHED' | 'CANCELLED'
  };
}

export async function getPortalSettings(): Promise<PortalSettings> {
  const db = await getDb();
  const res = await db.execute('SELECT * FROM portal_settings WHERE id = 1');
  return mapPortalSettings(res.rows[0]);
}

export async function listShippingModels(onlyActive = false): Promise<ShippingModel[]> {
  const db = await getDb();
  const sql = onlyActive
    ? 'SELECT * FROM shipping_models WHERE is_active = 1 ORDER BY sort_order ASC, name_pt ASC'
    : 'SELECT * FROM shipping_models ORDER BY sort_order ASC, name_pt ASC';
  const res = await db.execute(sql);
  return res.rows.map(mapShippingModel);
}

export async function getShippingModelById(id: string): Promise<ShippingModel | null> {
  const db = await getDb();
  const res = await db.execute({ sql: 'SELECT * FROM shipping_models WHERE id = ?', args: [id] });
  if (res.rows.length === 0) return null;
  return mapShippingModel(res.rows[0]);
}

export async function listProducts(
  onlyActive = false,
  shopifyStoreId?: string
): Promise<Product[]> {
  const db = await getDb();
  const clauses: string[] = [];
  const args: (string | number)[] = [];

  if (onlyActive) {
    clauses.push('p.is_active = 1');
  }
  if (shopifyStoreId && shopifyStoreId !== 'ALL') {
    if (shopifyStoreId === 'MANUAL') {
      clauses.push('(p.shopify_store_id IS NULL OR p.shopify_product_id IS NULL)');
    } else {
      clauses.push(
        '(p.shopify_store_id IS NULL OR p.shopify_product_id IS NULL OR p.shopify_store_id = ?)'
      );
      args.push(shopifyStoreId);
    }
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const res = await db.execute({
    sql: `SELECT p.*, st.store_label AS shopify_store_label
          FROM products p
          LEFT JOIN shopify_stores st ON st.id = p.shopify_store_id
          ${whereSql}
          ORDER BY CASE WHEN p.shopify_store_id IS NULL OR p.shopify_product_id IS NULL THEN 0 ELSE 1 END, p.created_at DESC`,
    args
  });
  return res.rows.map(mapProduct);
}

export async function getProductById(id: string): Promise<Product | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT p.*, st.store_label AS shopify_store_label
          FROM products p
          LEFT JOIN shopify_stores st ON st.id = p.shopify_store_id
          WHERE p.id = ?`,
    args: [id]
  });
  if (res.rows.length === 0) return null;
  return mapProduct(res.rows[0]);
}

export async function listShopifyStores(): Promise<ShopifyStore[]> {
  const db = await getDb();
  const res = await db.execute('SELECT * FROM shopify_stores ORDER BY created_at DESC');
  return res.rows.map(mapShopifyStore);
}

export async function getShopifyStoreById(id: string): Promise<ShopifyStore | null> {
  const db = await getDb();
  const res = await db.execute({ sql: 'SELECT * FROM shopify_stores WHERE id = ?', args: [id] });
  if (res.rows.length === 0) return null;
  return mapShopifyStore(res.rows[0]);
}

export async function getShopifyStoreByDomain(shopDomain: string): Promise<ShopifyStore | null> {
  const db = await getDb();
  const clean = shopDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  const res = await db.execute({
    sql: 'SELECT * FROM shopify_stores WHERE LOWER(shop_domain) = ?',
    args: [clean]
  });
  if (res.rows.length === 0) return null;
  return mapShopifyStore(res.rows[0]);
}

export async function listAppmaxAccounts(): Promise<AppmaxAccount[]> {
  const db = await getDb();
  const res = await db.execute('SELECT * FROM appmax_accounts ORDER BY created_at DESC');
  return res.rows.map(mapAppmaxAccount);
}

export async function getAppmaxAccountById(id: string): Promise<AppmaxAccount | null> {
  const db = await getDb();
  const res = await db.execute({ sql: 'SELECT * FROM appmax_accounts WHERE id = ?', args: [id] });
  if (res.rows.length === 0) return null;
  return mapAppmaxAccount(res.rows[0]);
}

export async function getAppmaxAccountByExternalId(
  externalId: string
): Promise<AppmaxAccount | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: 'SELECT * FROM appmax_accounts WHERE LOWER(external_id) = ? LIMIT 1',
    args: [externalId.trim().toLowerCase()]
  });
  if (res.rows.length === 0) return null;
  return mapAppmaxAccount(res.rows[0]);
}

export async function generateUniqueTrackingCode(countryCode: CountryCode): Promise<string> {
  const db = await getDb();
  const generator = COUNTRIES[countryCode]?.generateCode || COUNTRIES.MX.generateCode;
  for (let i = 0; i < 15; i++) {
    const candidate = generator().toUpperCase();
    const check = await db.execute({
      sql: 'SELECT id FROM shipments WHERE tracking_code = ?',
      args: [candidate]
    });
    if (check.rows.length === 0) {
      return candidate;
    }
  }
  return `${countryCode}${Date.now().toString().slice(-8)}X`;
}

export async function hydrateShipment(shipment: Shipment): Promise<Shipment> {
  const db = await getDb();
  const [smRes, itemsRes, eventsRes, schedRes] = await Promise.all([
    db.execute({ sql: 'SELECT * FROM shipping_models WHERE id = ?', args: [shipment.shippingModelId] }),
    db.execute({ sql: 'SELECT * FROM shipment_items WHERE shipment_id = ?', args: [shipment.id] }),
    db.execute({
      sql: 'SELECT * FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at DESC, created_at DESC',
      args: [shipment.id]
    }),
    db.execute({
      sql: 'SELECT * FROM scheduled_events WHERE shipment_id = ? ORDER BY scheduled_for ASC',
      args: [shipment.id]
    })
  ]);

  return {
    ...shipment,
    shippingModel: smRes.rows[0] ? mapShippingModel(smRes.rows[0]) : undefined,
    items: itemsRes.rows.map(mapShipmentItem),
    events: eventsRes.rows.map(mapTrackingEvent),
    scheduledEvents: schedRes.rows.map(mapScheduledEvent)
  };
}

export async function getShipmentById(id: string): Promise<Shipment | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT s.*, st.store_label AS shopify_store_label
          FROM shipments s
          LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
          WHERE s.id = ?`,
    args: [id]
  });
  if (res.rows.length === 0) return null;
  return hydrateShipment(mapShipmentRow(res.rows[0]));
}

export async function getShipmentByTrackingCode(code: string): Promise<Shipment | null> {
  const db = await getDb();
  const cleanCode = code.trim().toUpperCase();
  const res = await db.execute({
    sql: `SELECT s.*, st.store_label AS shopify_store_label
          FROM shipments s
          LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
          WHERE UPPER(s.tracking_code) = ?`,
    args: [cleanCode]
  });
  if (res.rows.length === 0) return null;
  return hydrateShipment(mapShipmentRow(res.rows[0]));
}

export interface ShipmentFilterOptions {
  search?: string;
  country?: string;
  status?: string;
  shippingModelId?: string;
  shopifySyncStatus?: string;
  shopifyStoreId?: string;
  appmaxOnly?: boolean;
  appmaxAccountId?: string;
  appmaxSyncStatus?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function listShipments(filters: ShipmentFilterOptions = {}): Promise<Shipment[]> {
  const db = await getDb();
  const clauses: string[] = [];
  const args: (string | number)[] = [];

  if (filters.country && filters.country !== 'ALL') {
    clauses.push('s.country_code = ?');
    args.push(filters.country);
  }
  if (filters.status && filters.status !== 'ALL') {
    clauses.push('s.current_status = ?');
    args.push(filters.status);
  }
  if (filters.shippingModelId && filters.shippingModelId !== 'ALL') {
    clauses.push('s.shipping_model_id = ?');
    args.push(filters.shippingModelId);
  }
  if (filters.shopifySyncStatus && filters.shopifySyncStatus !== 'ALL') {
    if (filters.shopifySyncStatus === 'PENDING_APPROVAL') {
      clauses.push("(s.shopify_sync_status = 'PENDING_APPROVAL' OR s.shopify_sync_status = 'SYNC_ERROR')");
    } else {
      clauses.push('s.shopify_sync_status = ?');
      args.push(filters.shopifySyncStatus);
    }
  }
  if (filters.shopifyStoreId && filters.shopifyStoreId !== 'ALL') {
    if (filters.shopifyStoreId === 'MANUAL') {
      clauses.push('s.shopify_store_id IS NULL');
    } else {
      clauses.push('s.shopify_store_id = ?');
      args.push(filters.shopifyStoreId);
    }
  }
  if (filters.appmaxOnly) {
    clauses.push(
      "((s.gateway_order_id IS NOT NULL AND s.gateway_order_id != '') OR s.appmax_account_id IS NOT NULL)"
    );
  }
  if (filters.appmaxAccountId && filters.appmaxAccountId !== 'ALL') {
    clauses.push('s.appmax_account_id = ?');
    args.push(filters.appmaxAccountId);
  }
  if (filters.appmaxSyncStatus && filters.appmaxSyncStatus !== 'ALL') {
    if (filters.appmaxSyncStatus === 'SYNCED') {
      clauses.push("s.appmax_sync_status = 'SYNCED'");
    } else if (filters.appmaxSyncStatus === 'PENDING') {
      clauses.push("(s.appmax_sync_status IS NULL OR s.appmax_sync_status != 'SYNCED')");
    } else {
      clauses.push('s.appmax_sync_status = ?');
      args.push(filters.appmaxSyncStatus);
    }
  }
  // Strictly filter Appmax orders by their real Appmax purchase date (order_created_at) — NEVER by panel processing date (created_at)
  const fromIso = dateBoundaryToUtcIso(filters.dateFrom, false);
  const toIso = dateBoundaryToUtcIso(filters.dateTo, true);
  if (fromIso || toIso) {
    if (filters.appmaxOnly) {
      clauses.push('s.order_created_at IS NOT NULL');
      if (fromIso) {
        clauses.push('s.order_created_at >= ?');
        args.push(fromIso);
      }
      if (toIso) {
        clauses.push('s.order_created_at <= ?');
        args.push(toIso);
      }
    } else {
      if (fromIso) {
        clauses.push('COALESCE(s.order_created_at, s.created_at) >= ?');
        args.push(fromIso);
      }
      if (toIso) {
        clauses.push('COALESCE(s.order_created_at, s.created_at) <= ?');
        args.push(toIso);
      }
    }
  }

  if (filters.search && filters.search.trim()) {
    const term = `%${filters.search.trim().replace(/^#/, '').toLowerCase()}%`;
    clauses.push(
      "(LOWER(s.tracking_code) LIKE ? OR LOWER(s.customer_name) LIKE ? OR LOWER(s.customer_email) LIKE ? OR LOWER(COALESCE(s.shopify_order_number, '')) LIKE ? OR LOWER(COALESCE(s.gateway_order_id, '')) LIKE ? OR LOWER(COALESCE(s.customer_document, '')) LIKE ? OR LOWER(s.city) LIKE ?)"
    );
    args.push(term, term, term, term, term, term, term);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const res = await db.execute({
    sql: `SELECT s.*, st.store_label AS shopify_store_label
          FROM shipments s
          LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
          ${whereSql}
          ORDER BY COALESCE(s.order_created_at, s.created_at) DESC, s.created_at DESC
          LIMIT 1000`,
    args
  });

  const shipments = res.rows.map(mapShipmentRow);
  if (shipments.length === 0) return [];

  // Batch fetch shipping models and items for table display
  const modelsMap = new Map((await listShippingModels(false)).map((m) => [m.id, m]));
  const itemsRes = await db.execute('SELECT * FROM shipment_items');
  const itemsByShipment = new Map<string, ShipmentItem[]>();
  for (const r of itemsRes.rows) {
    const item = mapShipmentItem(r);
    const arr = itemsByShipment.get(item.shipmentId) || [];
    arr.push(item);
    itemsByShipment.set(item.shipmentId, arr);
  }

  return shipments.map((s) => ({
    ...s,
    shippingModel: modelsMap.get(s.shippingModelId),
    items: itemsByShipment.get(s.id) || []
  }));
}

export interface DashboardMetrics {
  totalActive: number;
  preparing: number;
  inTransit: number;
  outForDelivery: number;
  delivered: number;
  exceptions: number;
  pendingShopifyApproval: number;
  syncErrorCount: number;
}

export async function getDashboardMetrics(shopifyStoreId?: string): Promise<DashboardMetrics> {
  const db = await getDb();
  let sql = 'SELECT current_status, shopify_sync_status FROM shipments';
  const args: (string | number)[] = [];

  if (shopifyStoreId && shopifyStoreId !== 'ALL') {
    if (shopifyStoreId === 'MANUAL') {
      sql += ' WHERE shopify_store_id IS NULL';
    } else {
      sql += ' WHERE shopify_store_id = ?';
      args.push(shopifyStoreId);
    }
  }

  const res = await db.execute({ sql, args });
  let totalActive = 0;
  let preparing = 0;
  let inTransit = 0;
  let outForDelivery = 0;
  let delivered = 0;
  let exceptions = 0;
  let pendingShopifyApproval = 0;
  let syncErrorCount = 0;

  for (const r of res.rows) {
    const st = String(r.current_status) as ShipmentStatus;
    const syncSt = String(r.shopify_sync_status);

    if (syncSt === 'PENDING_APPROVAL' || syncSt === 'SYNC_ERROR') pendingShopifyApproval++;
    if (syncSt === 'SYNC_ERROR') syncErrorCount++;

    if (st === 'DELIVERED') {
      delivered++;
    } else {
      totalActive++;
    }

    if (st === 'PREPARING') preparing++;
    else if (st === 'DISPATCHED' || st === 'IN_TRANSIT' || st === 'AT_DESTINATION_HUB') inTransit++;
    else if (st === 'OUT_FOR_DELIVERY') outForDelivery++;
    else if (st === 'DELIVERY_ATTEMPT_FAILED' || st === 'ADDRESS_ISSUE' || st === 'DELAYED') exceptions++;
  }

  return {
    totalActive,
    preparing,
    inTransit,
    outForDelivery,
    delivered,
    exceptions,
    pendingShopifyApproval,
    syncErrorCount
  };
}

export function createUuid(): string {
  return crypto.randomUUID();
}
