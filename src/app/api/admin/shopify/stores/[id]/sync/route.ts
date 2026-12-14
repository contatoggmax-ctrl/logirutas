import { NextRequest, NextResponse } from 'next/server';
import { getPortalSettings, getShopifyStoreById } from '@/lib/db/queries';
import { isDemoToken, registerShopifyOrderWebhooks } from '@/lib/shopify/client';
import { syncRecentOrdersFromShopify } from '@/lib/shopify/sync';

function resolveRequestOrigin(req: NextRequest): string {
  const proto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    req.nextUrl.protocol.replace(':', '') ||
    'https';
  const host =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host')?.trim() ||
    req.nextUrl.host;
  return `${proto}://${host}`.replace(/\/$/, '');
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await syncRecentOrdersFromShopify(id);

    // Best-effort auto-register orders/paid webhook once Protected Customer Data is unlocked
    const store = await getShopifyStoreById(id).catch(() => null);
    if (store && !store.webhooksRegistered && !isDemoToken(store.accessToken)) {
      const origin = resolveRequestOrigin(req);
      const settings = await getPortalSettings().catch(() => null);
      const baseUrl =
        origin.startsWith('https://') && !origin.includes('localhost')
          ? origin
          : settings?.publicBaseUrl || origin;
      await registerShopifyOrderWebhooks(store, baseUrl).catch(() => null);
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao sincronizar pedidos.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
