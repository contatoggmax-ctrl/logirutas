import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getProductById } from '@/lib/db/queries';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await getProductById(id);
    if (!existing) {
      return NextResponse.json({ error: 'Produto não encontrado.' }, { status: 404 });
    }

    const body = await req.json();
    const db = await getDb();
    const nowIso = new Date().toISOString();

    let variants = existing.variants;
    if (Array.isArray(body.variants)) {
      variants = body.variants.map((v: unknown) => String(v).trim()).filter(Boolean);
    } else if (typeof body.variantsText === 'string') {
      variants = body.variantsText
        .split(',')
        .map((v: string) => v.trim())
        .filter(Boolean);
    }

    const nextStoreId =
      body.shopifyStoreId !== undefined
        ? body.shopifyStoreId &&
          body.shopifyStoreId !== 'ALL' &&
          body.shopifyStoreId !== 'GLOBAL' &&
          body.shopifyStoreId !== 'MANUAL'
          ? String(body.shopifyStoreId)
          : null
        : existing.shopifyStoreId ?? null;

    await db.execute({
      sql: `UPDATE products
            SET shopify_store_id = ?,
                name_es = ?,
                internal_name_pt = ?,
                sku = ?,
                image_url = ?,
                variants_json = ?,
                is_active = ?,
                updated_at = ?
            WHERE id = ?`,
      args: [
        nextStoreId,
        body.nameEs !== undefined ? String(body.nameEs).trim() : existing.nameEs,
        body.internalNamePt !== undefined
          ? body.internalNamePt
            ? String(body.internalNamePt).trim()
            : null
          : existing.internalNamePt,
        body.sku !== undefined ? (body.sku ? String(body.sku).trim() : null) : existing.sku,
        body.imageUrl !== undefined
          ? body.imageUrl
            ? String(body.imageUrl).trim()
            : null
          : existing.imageUrl,
        JSON.stringify(variants),
        typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.isActive ? 1 : 0,
        nowIso,
        id
      ]
    });

    const updated = await getProductById(id);
    return NextResponse.json({ ok: true, product: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar produto.';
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
    await db.execute({ sql: 'DELETE FROM products WHERE id = ?', args: [id] });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao remover produto.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
