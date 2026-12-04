import { NextRequest, NextResponse } from 'next/server';
import { getShipmentById } from '@/lib/db/queries';
import { approveAndPushFulfillmentToShopify } from '@/lib/shopify/sync';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const forceLocalOnly = Boolean(body?.forceLocalOnly);
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;

    const result = await approveAndPushFulfillmentToShopify(id, origin, forceLocalOnly);
    const shipment = await getShipmentById(id);
    return NextResponse.json({
      ok: true,
      mode: result.mode,
      trackingUrl: result.trackingUrl,
      scheduledSteps: result.scheduledSteps,
      shipment
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao enviar para a Shopify.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
