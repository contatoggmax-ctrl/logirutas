import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getShopifyStoreById } from '@/lib/db/queries';
import { cleanShopDomain } from '@/lib/shopify/client';
import { normalizeCountryCode } from '@/lib/constants/countries';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await getShopifyStoreById(id);
    if (!existing) {
      return NextResponse.json({ error: 'Loja não encontrada.' }, { status: 404 });
    }

    const body = await req.json();
    const db = await getDb();

    const nextClientId =
      body.clientId !== undefined
        ? String(body.clientId || '').trim() || null
        : existing.clientId;
    const nextClientSecret =
      body.clientSecret !== undefined && String(body.clientSecret).trim() !== ''
        ? String(body.clientSecret).trim()
        : existing.clientSecret;

    await db.execute({
      sql: `UPDATE shopify_stores
            SET store_label = ?,
                shop_domain = ?,
                default_country = ?,
                access_token = ?,
                client_id = ?,
                client_secret = ?,
                webhook_secret = ?,
                default_shipping_model_id = ?,
                rate_mappings_json = ?,
                is_active = ?
            WHERE id = ?`,
      args: [
        body.storeLabel ?? existing.storeLabel,
        body.shopDomain ? cleanShopDomain(String(body.shopDomain)) : existing.shopDomain,
        body.defaultCountry
          ? normalizeCountryCode(body.defaultCountry, existing.defaultCountry)
          : existing.defaultCountry,
        body.accessToken ?? existing.accessToken,
        nextClientId,
        nextClientSecret,
        body.webhookSecret ?? existing.webhookSecret,
        body.defaultShippingModelId !== undefined
          ? body.defaultShippingModelId
          : existing.defaultShippingModelId,
        body.rateMappings
          ? JSON.stringify(body.rateMappings)
          : JSON.stringify(existing.rateMappings),
        typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.isActive ? 1 : 0,
        id
      ]
    });

    const updated = await getShopifyStoreById(id);
    return NextResponse.json({ ok: true, store: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar loja Shopify.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await getDb();
    await db.execute({ sql: 'DELETE FROM shopify_stores WHERE id = ?', args: [id] });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao excluir loja Shopify.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
