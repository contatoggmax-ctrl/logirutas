import { NextRequest, NextResponse } from 'next/server';
import { syncRecentOrdersFromShopify } from '@/lib/shopify/sync';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await syncRecentOrdersFromShopify(id);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao sincronizar pedidos.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
