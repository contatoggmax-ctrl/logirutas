import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Client, createClient } from '@libsql/client';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { seedDatabaseIfNeeded } from './seed';

declare global {
  // eslint-disable-next-line no-var
  var __latamTrackerDbClient: Client | undefined;
  // eslint-disable-next-line no-var
  var __latamTrackerDbInitPromise: Promise<void> | undefined;
}

export function getRawClient(): Client {
  if (globalThis.__latamTrackerDbClient) {
    return globalThis.__latamTrackerDbClient;
  }

  const rawEnvUrl =
    process.env.DATABASE_URL ||
    process.env.TURSO_DATABASE_URL ||
    process.env.LIBSQL_URL ||
    '';
  let url = rawEnvUrl.replace(/^["']|["']$/g, '').trim();

  const rawEnvToken =
    process.env.DATABASE_AUTH_TOKEN ||
    process.env.TURSO_AUTH_TOKEN ||
    process.env.LIBSQL_AUTH_TOKEN ||
    '';
  const authToken = rawEnvToken.replace(/^["']|["']$/g, '').trim() || undefined;

  if (!url) {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    if (isServerless) {
      url = 'file:/tmp/latam-tracker.db';
    } else {
      const dataDir = path.join(process.cwd(), 'data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      url = `file:${path.join(dataDir, 'latam-tracker.db')}`;
    }
  }

  const client = createClient({
    url,
    authToken
  });

  globalThis.__latamTrackerDbClient = client;
  return client;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS portal_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    brand_name TEXT NOT NULL,
    brand_subtitle_es TEXT NOT NULL,
    public_base_url TEXT NOT NULL,
    primary_color TEXT NOT NULL,
    logo_url TEXT,
    support_whatsapp TEXT,
    support_email TEXT,
    message_template_es TEXT NOT NULL,
    email_config_json TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS shipping_models (
    id TEXT PRIMARY KEY,
    name_pt TEXT NOT NULL,
    name_es TEXT NOT NULL,
    badge_es TEXT,
    unit TEXT NOT NULL,
    min_value INTEGER NOT NULL,
    max_value INTEGER NOT NULL,
    is_express INTEGER NOT NULL DEFAULT 0,
    partner_handoff_default INTEGER NOT NULL DEFAULT 0,
    absent_retry_default INTEGER NOT NULL DEFAULT 0,
    auto_rules_json TEXT NOT NULL DEFAULT '[]',
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS shopify_stores (
    id TEXT PRIMARY KEY,
    store_label TEXT NOT NULL,
    shop_domain TEXT NOT NULL UNIQUE,
    default_country TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    token_expires_at TEXT,
    client_id TEXT,
    client_secret TEXT,
    webhook_secret TEXT NOT NULL,
    webhooks_registered INTEGER NOT NULL DEFAULT 0,
    api_version TEXT NOT NULL DEFAULT '2025-01',
    default_shipping_model_id TEXT,
    default_product_id TEXT,
    default_variant_label TEXT,
    default_partner_handoff INTEGER NOT NULL DEFAULT 0,
    default_absent_retry INTEGER NOT NULL DEFAULT 0,
    rate_mappings_json TEXT NOT NULL DEFAULT '[]',
    is_active INTEGER NOT NULL DEFAULT 1,
    last_sync_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    shopify_store_id TEXT,
    shopify_product_id TEXT,
    name_es TEXT NOT NULL,
    internal_name_pt TEXT,
    sku TEXT,
    image_url TEXT,
    variants_json TEXT NOT NULL DEFAULT '[]',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS shipments (
    id TEXT PRIMARY KEY,
    tracking_code TEXT NOT NULL UNIQUE,
    country_code TEXT NOT NULL,
    shopify_store_id TEXT,
    shopify_order_id TEXT,
    shopify_order_number TEXT,
    shopify_sync_status TEXT NOT NULL DEFAULT 'MANUAL',
    shopify_sync_error TEXT,
    shopify_fulfillment_id TEXT,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT,
    address_line1 TEXT NOT NULL,
    address_line2 TEXT,
    neighborhood TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    postal_code TEXT,
    shipping_model_id TEXT NOT NULL,
    current_status TEXT NOT NULL,
    auto_progression INTEGER NOT NULL DEFAULT 1,
    partner_handoff_enabled INTEGER NOT NULL DEFAULT 0,
    absent_retry_enabled INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    estimated_min TEXT NOT NULL,
    estimated_max TEXT NOT NULL,
    internal_notes TEXT,
    refund_data_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    delivered_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shipments_tracking_code ON shipments(tracking_code)`,
  `CREATE INDEX IF NOT EXISTS idx_shipments_country ON shipments(country_code)`,
  `CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(current_status)`,
  `CREATE INDEX IF NOT EXISTS idx_shipments_shopify_sync ON shipments(shopify_sync_status)`,
  `CREATE TABLE IF NOT EXISTS shipment_items (
    id TEXT PRIMARY KEY,
    shipment_id TEXT NOT NULL,
    product_id TEXT,
    product_name_es_snapshot TEXT NOT NULL,
    product_image_snapshot TEXT,
    variant_label TEXT,
    quantity INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shipment_items_shipment ON shipment_items(shipment_id)`,
  `CREATE TABLE IF NOT EXISTS tracking_events (
    id TEXT PRIMARY KEY,
    shipment_id TEXT NOT NULL,
    status_code TEXT NOT NULL,
    title_es TEXT NOT NULL,
    description_es TEXT NOT NULL,
    location_label TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'MANUAL',
    occurred_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tracking_events_shipment ON tracking_events(shipment_id)`,
  `CREATE TABLE IF NOT EXISTS scheduled_events (
    id TEXT PRIMARY KEY,
    shipment_id TEXT NOT NULL,
    status_code TEXT NOT NULL,
    title_es TEXT NOT NULL,
    description_es TEXT NOT NULL,
    location_label TEXT NOT NULL,
    scheduled_for TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'PENDING',
    FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_scheduled_events_pending ON scheduled_events(state, scheduled_for)`,
  `CREATE TABLE IF NOT EXISTS appmax_accounts (
    id TEXT PRIMARY KEY,
    account_label TEXT NOT NULL,
    client_id TEXT NOT NULL,
    client_secret TEXT NOT NULL,
    external_id TEXT,
    webhook_secret TEXT NOT NULL,
    environment TEXT NOT NULL DEFAULT 'production',
    access_token TEXT,
    token_expires_at TEXT,
    default_country TEXT NOT NULL DEFAULT 'AR',
    default_shipping_model_id TEXT,
    default_product_id TEXT,
    default_variant_label TEXT,
    default_partner_handoff INTEGER NOT NULL DEFAULT 0,
    default_absent_retry INTEGER NOT NULL DEFAULT 0,
    auto_send_email INTEGER NOT NULL DEFAULT 1,
    auto_push_tracking INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    last_sync_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS appmax_csv_codes (
    order_id TEXT PRIMARY KEY,
    tracking_code TEXT NOT NULL,
    country_code TEXT NOT NULL DEFAULT 'AR',
    created_at TEXT NOT NULL
  )`
];

export async function getDb(): Promise<Client> {
  const client = getRawClient();
  if (!globalThis.__latamTrackerDbInitPromise) {
    globalThis.__latamTrackerDbInitPromise = (async () => {
      for (const stmt of SCHEMA_STATEMENTS) {
        await client.execute(stmt);
      }
      // Ensure additional columns exist on existing tables without creating any new DB
      const alterStatements = [
        'ALTER TABLE shipments ADD COLUMN refund_data_json TEXT',
        'ALTER TABLE shipping_models ADD COLUMN partner_handoff_default INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE shipping_models ADD COLUMN absent_retry_default INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE shipments ADD COLUMN partner_handoff_enabled INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE shipments ADD COLUMN absent_retry_enabled INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE shipments ADD COLUMN next_attempt_at TEXT',
        'ALTER TABLE shipments ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE portal_settings ADD COLUMN email_config_json TEXT',
        'ALTER TABLE shopify_stores ADD COLUMN client_id TEXT',
        'ALTER TABLE shopify_stores ADD COLUMN client_secret TEXT',
        'ALTER TABLE shopify_stores ADD COLUMN webhooks_registered INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE products ADD COLUMN shopify_store_id TEXT',
        'ALTER TABLE shopify_stores ADD COLUMN default_product_id TEXT',
        'ALTER TABLE shopify_stores ADD COLUMN default_variant_label TEXT',
        'ALTER TABLE shopify_stores ADD COLUMN default_partner_handoff INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE shopify_stores ADD COLUMN default_absent_retry INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE shopify_stores ADD COLUMN refresh_token TEXT',
        'ALTER TABLE shopify_stores ADD COLUMN token_expires_at TEXT',
        'ALTER TABLE shipments ADD COLUMN customer_document TEXT',
        'ALTER TABLE shipments ADD COLUMN gateway_order_id TEXT',
        'ALTER TABLE shipments ADD COLUMN appmax_account_id TEXT',
        'ALTER TABLE shipments ADD COLUMN appmax_sync_status TEXT',
        'ALTER TABLE shipments ADD COLUMN appmax_sync_error TEXT',
        'ALTER TABLE appmax_accounts ADD COLUMN merchant_id TEXT',
        'ALTER TABLE appmax_accounts ADD COLUMN merchant_name TEXT',
        'ALTER TABLE shipments ADD COLUMN order_created_at TEXT'
      ];
      for (const alt of alterStatements) {
        try {
          await client.execute(alt);
        } catch {
          // Column already exists
        }
      }
      // Backfill shopify_store_id on already-imported products using shipment_items -> shipments
      try {
        await client.execute(`
          UPDATE products
          SET shopify_store_id = (
            SELECT s.shopify_store_id
            FROM shipment_items si
            JOIN shipments s ON s.id = si.shipment_id
            WHERE si.product_id = products.id AND s.shopify_store_id IS NOT NULL
            LIMIT 1
          )
          WHERE shopify_store_id IS NULL AND shopify_product_id IS NOT NULL
        `);
        // Ensure all manually created products (without shopify_product_id) are global across all stores so they never disappear when switching store dashboards
        await client.execute(`
          UPDATE products
          SET shopify_store_id = NULL
          WHERE shopify_product_id IS NULL AND shopify_store_id IS NOT NULL
        `);
        // Reset any shipments on real stores that previously got synthetic 'synced_%' or 'local_%' without a real Shopify fulfillment ID
        await client.execute(`
          UPDATE shipments
          SET shopify_sync_status = 'PENDING_APPROVAL',
              shopify_fulfillment_id = NULL
          WHERE shopify_store_id IS NOT NULL
            AND shopify_order_id IS NOT NULL
            AND shopify_sync_status = 'SYNCED'
            AND (
              shopify_fulfillment_id IS NULL
              OR shopify_fulfillment_id LIKE 'synced_%'
              OR shopify_fulfillment_id LIKE 'local_%'
            )
        `);
      } catch {
        // Ignore if empty
      }
      await seedDatabaseIfNeeded(client);

      // Upgrade legacy vercel.app / bare logirutas.com / localhost portal URL to official https://www.logirutas.com
      try {
        await client.execute(`
          UPDATE portal_settings
          SET public_base_url = 'https://www.logirutas.com'
          WHERE TRIM(COALESCE(public_base_url, '')) = ''
             OR LOWER(TRIM(public_base_url)) IN (
               'https://logirutas.com',
               'https://logirutas.com/',
               'http://logirutas.com',
               'http://www.logirutas.com',
               'https://logirutas.vercel.app',
               'https://logirutas.vercel.app/',
               'http://localhost:3000'
             )
             OR LOWER(public_base_url) LIKE '%.vercel.app%'
        `);
      } catch {
        // Ignore if table locked transiently
      }

      // Ensure user 'admin100k' (password '100k') exists on existing Turso/SQLite DBs and remove old demo login
      try {
        const targetUser = 'admin100k';
        const targetPass = '100k';
        const existingAdmin = await client.execute({
          sql: 'SELECT id, password_hash FROM admins WHERE LOWER(email) = ? LIMIT 1',
          args: [targetUser]
        });
        if (existingAdmin.rows.length === 0) {
          await client.execute({
            sql: `INSERT INTO admins (id, name, email, password_hash, created_at)
                  VALUES (?, ?, ?, ?, ?)`,
            args: [
              crypto.randomUUID(),
              'Admin 100k',
              targetUser,
              hashPassword(targetPass),
              new Date().toISOString()
            ]
          });
        } else if (!verifyPassword(targetPass, String(existingAdmin.rows[0].password_hash || ''))) {
          await client.execute({
            sql: 'UPDATE admins SET password_hash = ? WHERE id = ?',
            args: [hashPassword(targetPass), String(existingAdmin.rows[0].id)]
          });
        }
        await client.execute("DELETE FROM admins WHERE LOWER(email) = 'admin@loja.com'");
      } catch {
        // Ignore if table locked transiently
      }
    })().catch((err) => {
      globalThis.__latamTrackerDbInitPromise = undefined;
      throw err;
    });
  }
  await globalThis.__latamTrackerDbInitPromise;
  return client;
}
