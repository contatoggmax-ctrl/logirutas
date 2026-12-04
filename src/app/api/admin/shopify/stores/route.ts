import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  getShopifyStoreByDomain,
  getShopifyStoreById,
  listShippingModels,
  listShopifyStores
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { cleanShopDomain } from '@/lib/shopify/client';

export async function GET() {
  const [stores, shippingModels] = await Promise.all([
    listShopifyStores(),
    listShippingModels(true)
  ]);
  const envCredentialsConfigured = Boolean(
    process.env.SHOPIFY_CLIENT_ID?.trim() && process.env.SHOPIFY_CLIENT_SECRET?.trim()
  );
  return NextResponse.json({ stores, shippingModels, envCredentialsConfigured });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const storeLabel = String(body.storeLabel || '').trim();
    const shopDomain = cleanShopDomain(String(body.shopDomain || ''));
    const defaultCountry = normalizeCountryCode(body.defaultCountry, 'MX');
    const clientId = body.clientId ? String(body.clientId).trim() : null;
    const clientSecret = body.clientSecret ? String(body.clientSecret).trim() : null;
    const rawAccessToken = String(body.accessToken || '').trim();
    const webhookSecret = String(body.webhookSecret || '').trim();

    const envCreds = Boolean(
      process.env.SHOPIFY_CLIENT_ID?.trim() && process.env.SHOPIFY_CLIENT_SECRET?.trim()
    );
    const accessToken = rawAccessToken || 'PENDING_OAUTH';

    if (!storeLabel || !shopDomain) {
      return NextResponse.json(
        { error: 'Informe o Nome Identificador e o Domínio (.myshopify.com).' },
        { status: 400 }
      );
    }

    if (
      (accessToken === 'PENDING_OAUTH' || accessToken === 'CLIENT_CREDENTIALS') &&
      !((clientId && clientSecret) || envCreds)
    ) {
      return NextResponse.json(
        {
          error:
            'Informe o Client ID e o Client Secret do Dev Dashboard da Shopify (ou configure SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET no .env).'
        },
        { status: 400 }
      );
    }

    const db = await getDb();
    const existingByDomain = await getShopifyStoreByDomain(shopDomain);

    if (existingByDomain) {
      await db.execute({
        sql: `UPDATE shopify_stores
              SET store_label = ?,
                  default_country = ?,
                  access_token = ?,
                  client_id = COALESCE(?, client_id),
                  client_secret = COALESCE(?, client_secret),
                  webhook_secret = ?,
                  default_shipping_model_id = ?,
                  is_active = 1
              WHERE id = ?`,
        args: [
          storeLabel,
          defaultCountry,
          accessToken === 'PENDING_OAUTH' && existingByDomain.accessToken.startsWith('shpat_') && !existingByDomain.accessToken.startsWith('shpat_demo')
            ? existingByDomain.accessToken
            : accessToken,
          clientId,
          clientSecret,
          webhookSecret || clientSecret || existingByDomain.webhookSecret || 'whsec_optional',
          body.defaultShippingModelId || existingByDomain.defaultShippingModelId || 'sla-express-24-48',
          existingByDomain.id
        ]
      });
      const updated = await getShopifyStoreById(existingByDomain.id);
      return NextResponse.json({ ok: true, store: updated }, { status: 200 });
    }

    const id = createUuid();
    const nowIso = new Date().toISOString();

    await db.execute({
      sql: `INSERT INTO shopify_stores (
        id, store_label, shop_domain, default_country, access_token, client_id, client_secret,
        webhook_secret, webhooks_registered, api_version, default_shipping_model_id,
        rate_mappings_json, is_active, last_sync_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1, NULL, ?)`,
      args: [
        id,
        storeLabel,
        shopDomain,
        defaultCountry,
        accessToken,
        clientId,
        clientSecret,
        webhookSecret || clientSecret || 'whsec_optional',
        body.apiVersion || '2025-01',
        body.defaultShippingModelId || 'sla-express-24-48',
        JSON.stringify(Array.isArray(body.rateMappings) ? body.rateMappings : []),
        nowIso
      ]
    });

    const created = await getShopifyStoreById(id);
    return NextResponse.json({ ok: true, store: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao conectar loja Shopify.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
