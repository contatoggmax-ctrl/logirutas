import { NextRequest, NextResponse } from 'next/server';
import { getShopifyStoreById, listShopifyStores } from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { buildSimulatedShopifyOrderPayload, importShopifyOrderPayload } from '@/lib/shopify/sync';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    let store = body.storeId ? await getShopifyStoreById(String(body.storeId)) : null;

    if (!store) {
      const allStores = await listShopifyStores();
      store = allStores[0] || null;
    }

    const country = normalizeCountryCode(
      body.countryCode || store?.defaultCountry,
      'MX'
    );

    // If no store exists at all, synthesize an in-memory fallback store descriptor
    const effectiveStore = store || {
      id: 'simulated-store',
      storeLabel: `Shopify Simulada (${country})`,
      shopDomain: `sim-${country.toLowerCase()}.myshopify.com`,
      defaultCountry: country,
      accessToken: 'shpat_demo',
      refreshToken: null,
      tokenExpiresAt: null,
      clientId: null,
      clientSecret: null,
      webhookSecret: 'whsec_demo',
      webhooksRegistered: false,
      apiVersion: '2025-01',
      defaultShippingModelId: 'sla-express-24-48',
      defaultProductId: null,
      defaultVariantLabel: null,
      defaultPartnerHandoff: false,
      defaultAbsentRetry: false,
      rateMappings: [],
      isActive: true,
      lastSyncAt: null,
      createdAt: new Date().toISOString()
    };

    const payload = buildSimulatedShopifyOrderPayload(country);
    const result = await importShopifyOrderPayload(effectiveStore, payload);

    return NextResponse.json({
      ok: true,
      shipmentId: result.shipmentId,
      trackingCode: result.trackingCode,
      orderNumber: payload.name,
      country
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao simular pedido Webhook.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
