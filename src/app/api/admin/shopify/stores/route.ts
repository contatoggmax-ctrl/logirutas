import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { createUuid, getShopifyStoreById, listShippingModels, listShopifyStores } from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { cleanShopDomain } from '@/lib/shopify/client';

export async function GET() {
  const [stores, shippingModels] = await Promise.all([
    listShopifyStores(),
    listShippingModels(true)
  ]);
  return NextResponse.json({ stores, shippingModels });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const storeLabel = String(body.storeLabel || '').trim();
    const shopDomain = cleanShopDomain(String(body.shopDomain || ''));
    const defaultCountry = normalizeCountryCode(body.defaultCountry, 'MX');
    const accessToken = String(body.accessToken || '').trim();
    const webhookSecret = String(body.webhookSecret || '').trim();

    if (!storeLabel || !shopDomain || !accessToken) {
      return NextResponse.json(
        { error: 'Informe Nome da Loja, Domínio (.myshopify.com) e Access Token.' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const id = createUuid();
    const nowIso = new Date().toISOString();

    await db.execute({
      sql: `INSERT INTO shopify_stores (
        id, store_label, shop_domain, default_country, access_token, webhook_secret,
        api_version, default_shipping_model_id, rate_mappings_json, is_active, last_sync_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?)`,
      args: [
        id,
        storeLabel,
        shopDomain,
        defaultCountry,
        accessToken,
        webhookSecret || 'whsec_optional',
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
