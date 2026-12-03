import { NextRequest, NextResponse } from 'next/server';
import { getShopifyStoreById } from '@/lib/db/queries';
import { parseClientCredentials, verifyShopifyWebhookHmac } from '@/lib/shopify/client';
import { importShopifyOrderPayload, ShopifyOrderPayload } from '@/lib/shopify/sync';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ storeId: string }> }
) {
  try {
    const { storeId } = await context.params;
    const store = await getShopifyStoreById(storeId);
    if (!store || !store.isActive) {
      return NextResponse.json({ error: 'Shopify store not found or inactive' }, { status: 404 });
    }

    const rawBody = await req.text();
    const hmacHeader = req.headers.get('x-shopify-hmac-sha256');
    const creds = parseClientCredentials(store.accessToken);
    const valid = verifyShopifyWebhookHmac(
      rawBody,
      hmacHeader,
      store.webhookSecret,
      creds?.clientSecret
    );

    if (!valid) {
      return NextResponse.json({ error: 'Invalid Shopify HMAC signature' }, { status: 401 });
    }

    const orderPayload = JSON.parse(rawBody) as ShopifyOrderPayload;
    const result = await importShopifyOrderPayload(store, orderPayload);

    return NextResponse.json({
      ok: true,
      created: result.created,
      shipmentId: result.shipmentId,
      trackingCode: result.trackingCode
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook processing failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
