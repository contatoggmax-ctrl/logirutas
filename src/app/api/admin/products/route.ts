import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { createUuid, getProductById, listProducts } from '@/lib/db/queries';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const onlyActive = searchParams.get('active') === '1';
  const shopifyStoreId = searchParams.get('shopifyStoreId') || undefined;
  const products = await listProducts(onlyActive, shopifyStoreId);
  return NextResponse.json({ products });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();
    const nowIso = new Date().toISOString();

    // Support 1-click product duplication
    if (body.duplicateFromId) {
      const source = await getProductById(String(body.duplicateFromId));
      if (!source) {
        return NextResponse.json({ error: 'Produto original não encontrado.' }, { status: 404 });
      }
      const id = createUuid();
      await db.execute({
        sql: `INSERT INTO products (
          id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
          variants_json, is_active, created_at, updated_at
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, 1, ?, ?)`,
        args: [
          id,
          `${source.nameEs} (Copia)`,
          source.internalNamePt ? `${source.internalNamePt} (Cópia)` : null,
          source.sku ? `${source.sku}-COPY` : null,
          source.imageUrl,
          JSON.stringify(source.variants),
          nowIso,
          nowIso
        ]
      });
      const created = await getProductById(id);
      return NextResponse.json({ ok: true, product: created }, { status: 201 });
    }

    const nameEs = String(body.nameEs || '').trim();
    if (!nameEs) {
      return NextResponse.json({ error: 'Informe o nome do produto em espanhol.' }, { status: 400 });
    }

    const id = createUuid();
    const variants: string[] = Array.isArray(body.variants)
      ? body.variants.map((v: unknown) => String(v).trim()).filter(Boolean)
      : String(body.variantsText || '')
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean);

    const targetStoreId =
      body.restrictToStore === true &&
      body.shopifyStoreId &&
      body.shopifyStoreId !== 'ALL' &&
      body.shopifyStoreId !== 'MANUAL'
        ? String(body.shopifyStoreId)
        : null;

    await db.execute({
      sql: `INSERT INTO products (
        id, shopify_store_id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
        variants_json, is_active, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        targetStoreId,
        nameEs,
        body.internalNamePt ? String(body.internalNamePt).trim() : null,
        body.sku ? String(body.sku).trim() : null,
        body.imageUrl ? String(body.imageUrl).trim() : null,
        JSON.stringify(variants),
        body.isActive === false ? 0 : 1,
        nowIso,
        nowIso
      ]
    });

    const created = await getProductById(id);
    return NextResponse.json({ ok: true, product: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao criar produto.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
