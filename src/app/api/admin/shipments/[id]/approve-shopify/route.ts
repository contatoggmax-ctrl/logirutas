import { NextRequest, NextResponse } from 'next/server';
import { getShipmentById } from '@/lib/db/queries';
import { approveAndPushFulfillmentToShopify } from '@/lib/shopify/sync';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const origin = new URL(req.url).origin;
    const result = await approveAndPushFulfillmentToShopify(id, origin);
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
