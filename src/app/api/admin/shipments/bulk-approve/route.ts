import { NextRequest, NextResponse } from 'next/server';
import { approveAndPushFulfillmentToShopify } from '@/lib/shopify/sync';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const ids: string[] = Array.isArray(body.shipmentIds) ? body.shipmentIds : [];
    if (ids.length === 0) {
      return NextResponse.json({ error: 'Nenhum pedido selecionado.' }, { status: 400 });
    }

    const origin = new URL(req.url).origin;
    let approved = 0;
    const errors: { id: string; error: string }[] = [];

    for (const id of ids) {
      try {
        await approveAndPushFulfillmentToShopify(id, origin);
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
