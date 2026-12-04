import { NextRequest, NextResponse } from 'next/server';
import { getPortalSettings, getShopifyStoreById } from '@/lib/db/queries';
import { isDemoToken, registerShopifyOrderWebhooks } from '@/lib/shopify/client';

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
    const store = await getShopifyStoreById(id);
    if (!store) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    if (isDemoToken(store.accessToken)) {
      return NextResponse.json(
        { error: 'Autorize primeiro a loja real via OAuth antes de registrar webhooks.' },
        { status: 400 }
      );
    }

    const origin = resolveRequestOrigin(req);
    const settings = await getPortalSettings().catch(() => null);
    const baseUrl =
      origin.startsWith('https://') && !origin.includes('localhost')
        ? origin
        : settings?.publicBaseUrl || origin;

    const result = await registerShopifyOrderWebhooks(store, baseUrl);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.warning || 'Não foi possível registrar webhooks automaticamente.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      webhookUrl: result.webhookUrl,
      registered: result.registered,
      existing: result.existing,
      message:
        result.registered.length > 0
          ? `Webhook (${result.registered.join(', ')}) registrado automaticamente na Shopify!`
          : `Webhook (${result.existing.join(', ')}) já estava ativo na Shopify!`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao registrar webhooks na Shopify.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
