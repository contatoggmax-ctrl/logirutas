import { NextRequest, NextResponse } from 'next/server';
import { getShopifyStoreById } from '@/lib/db/queries';
import { testShopifyConnection } from '@/lib/shopify/client';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const store = await getShopifyStoreById(id);
    if (!store) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    const result = await testShopifyConnection(store);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha na conexão com Shopify.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
