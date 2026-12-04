import { NextRequest, NextResponse } from 'next/server';
import { approveAndPushFulfillmentToShopify } from '@/lib/shopify/sync';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const ids: string[] = Array.isArray(body.shipmentIds) ? body.shipmentIds : [];
    const forceLocalOnly = Boolean(body?.forceLocalOnly);
    if (ids.length === 0) {
      return NextResponse.json({ error: 'Nenhum pedido selecionado.' }, { status: 400 });
    }

    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;

    let approved = 0;
    const errors: { id: string; error: string }[] = [];

    for (const id of ids) {
      try {
        await approveAndPushFulfillmentToShopify(id, origin, forceLocalOnly);
        approved++;
      } catch (err) {
        errors.push({ id, error: err instanceof Error ? err.message : 'Erro desconhecido' });
      }
    }

    return NextResponse.json({ ok: true, approved, failed: errors.length, errors });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao aprovar pedidos em lote.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
