import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  getProductById,
  listProducts,
  listShopifyStores
} from '@/lib/db/queries';
import { isDemoToken, isPendingOAuthToken, shopifyAdminFetch } from '@/lib/shopify/client';

interface CsvProductHint {
  email?: string;
  customerName?: string;
  productName: string;
  variantLabel?: string | null;
  quantity?: number;
  sku?: string | null;
  storeLabel?: string | null;
}

interface CachedProductMatch {
  productName: string;
  variantLabel: string | null;
  quantity: number;
  imageUrl: string | null;
  sku: string | null;
  sourceLabel: string;
}

function normalizeEmail(raw?: string | null): string {
  const e = String(raw || '').trim().toLowerCase();
  if (!e || e === 'cliente@comprador.com' || !e.includes('@')) return '';
  return e;
}

function normalizePersonName(raw?: string | null): string {
  const clean = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || clean === 'cliente appmax' || clean === 'cliente shopify') return '';
  if (clean.split(' ').length < 2) return '';
  return clean;
}

function splitShopifyTitleAndVariant(fullTitle: string): {
  productName: string;
  variantLabel: string | null;
} {
  const trimmed = fullTitle.trim();
  // Standard Shopify CSV Lineitem name often formats variant as "Product Title - Variant Name"
  const lastDash = trimmed.lastIndexOf(' - ');
  if (lastDash > 10 && lastDash < trimmed.length - 3) {
    const base = trimmed.slice(0, lastDash).trim();
    const variant = trimmed.slice(lastDash + 3).trim();
    if (base && variant && variant.length <= 45) {
      return { productName: base, variantLabel: variant };
    }
  }
  return { productName: trimmed, variantLabel: null };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action: 'SCAN' | 'APPLY' = body.action === 'APPLY' ? 'APPLY' : 'SCAN';
    const db = await getDb();
    const nowIso = new Date().toISOString();

    if (action === 'APPLY') {
      const clearTaladroDefault = body.clearTaladroDefault !== false;
      let clearedDefaults = 0;

      if (clearTaladroDefault) {
        const taladroProds = await db.execute(
          "SELECT id FROM products WHERE LOWER(name_es) LIKE '%taladro%' OR LOWER(COALESCE(internal_name_pt, '')) LIKE '%taladro%'"
        );
        const taladroIds = taladroProds.rows.map((r) => String(r.id));
        if (taladroIds.length > 0) {
          const ph = taladroIds.map(() => '?').join(', ');
          const r1 = await db.execute({
            sql: `UPDATE appmax_accounts SET default_product_id = NULL, default_variant_label = NULL WHERE default_product_id IN (${ph})`,
            args: taladroIds
          });
          const r2 = await db.execute({
            sql: `UPDATE shopify_stores SET default_product_id = NULL, default_variant_label = NULL WHERE default_product_id IN (${ph})`,
            args: taladroIds
          });
          clearedDefaults = Number(r1.rowsAffected || 0) + Number(r2.rowsAffected || 0);
        }
      }

      // Helper to resolve or create a clean global catalog product by Spanish title
      const productIdByTitleCache = new Map<
        string,
        { id: string; nameEs: string; imageUrl: string | null }
      >();

      const resolveOrCreateProduct = async (
        productName: string,
        variantLabel?: string | null,
        imageUrl?: string | null,
        sku?: string | null
      ) => {
        const cleanTitle = productName.trim();
        const key = cleanTitle.toLowerCase();
        const cached = productIdByTitleCache.get(key);
        if (cached) return cached;

        const existing = await db.execute({
          sql: 'SELECT id, name_es, image_url FROM products WHERE LOWER(TRIM(name_es)) = ? LIMIT 1',
          args: [key]
        });
        if (existing.rows.length > 0) {
          const found = {
            id: String(existing.rows[0].id),
            nameEs: String(existing.rows[0].name_es),
            imageUrl: existing.rows[0].image_url
              ? String(existing.rows[0].image_url)
              : imageUrl || null
          };
          if (!existing.rows[0].image_url && imageUrl) {
            await db.execute({
              sql: 'UPDATE products SET image_url = ?, updated_at = ? WHERE id = ?',
              args: [imageUrl, nowIso, found.id]
            });
          }
          productIdByTitleCache.set(key, found);
          return found;
        }

        const newId = createUuid();
        await db.execute({
          sql: `INSERT INTO products (
            id, shopify_store_id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
            variants_json, is_active, created_at, updated_at
          ) VALUES (?, NULL, NULL, ?, ?, ?, ?, ?, 1, ?, ?)`,
          args: [
            newId,
            cleanTitle,
            cleanTitle,
            sku || null,
            imageUrl || null,
            JSON.stringify(variantLabel ? [variantLabel] : []),
            nowIso,
            nowIso
          ]
        });
        const created = { id: newId, nameEs: cleanTitle, imageUrl: imageUrl || null };
        productIdByTitleCache.set(key, created);
        return created;
      };

      const mode: 'RESTORE_MATCHED' | 'ASSIGN_BY_SHIPMENT_IDS' =
        body.mode === 'ASSIGN_BY_SHIPMENT_IDS' ? 'ASSIGN_BY_SHIPMENT_IDS' : 'RESTORE_MATCHED';

      let updatedCount = 0;

      if (mode === 'RESTORE_MATCHED') {
        const matches: Array<{
          shipmentId: string;
          productName: string;
          variantLabel?: string | null;
          quantity?: number;
          imageUrl?: string | null;
          sku?: string | null;
        }> = Array.isArray(body.matches) ? body.matches : [];

        for (const m of matches) {
          if (!m.shipmentId || !m.productName?.trim()) continue;
          const prod = await resolveOrCreateProduct(
            m.productName,
            m.variantLabel || null,
            m.imageUrl || null,
            m.sku || null
          );
          const qty = Math.max(1, Number(m.quantity) || 1);

          await db.execute({
            sql: 'DELETE FROM shipment_items WHERE shipment_id = ?',
            args: [m.shipmentId]
          });
          await db.execute({
            sql: `INSERT INTO shipment_items (
              id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [
              createUuid(),
              m.shipmentId,
              prod.id,
              prod.nameEs,
              prod.imageUrl,
              m.variantLabel?.trim() || null,
              qty
            ]
          });
          await db.execute({
            sql: 'UPDATE shipments SET updated_at = ? WHERE id = ?',
            args: [nowIso, m.shipmentId]
          });
          updatedCount++;
        }
      } else {
        const shipmentIds: string[] = Array.isArray(body.shipmentIds)
          ? body.shipmentIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
          : [];
        const rawProductId = String(body.productId || '').trim();
        const customName = String(body.customProductNameEs || '').trim();
        const customImage = String(body.customProductImageUrl || '').trim() || null;
        const variantLabel = String(body.variantLabel || '').trim() || null;

        let targetProd: { id: string; nameEs: string; imageUrl: string | null } | null = null;
        if (rawProductId === 'NEW' || (!rawProductId && customName)) {
          if (!customName) {
            return NextResponse.json(
              { error: 'Digite o nome em espanhol do produto para aplicar.' },
              { status: 400 }
            );
          }
          targetProd = await resolveOrCreateProduct(customName, variantLabel, customImage, null);
        } else if (rawProductId) {
          const existingProd = await getProductById(rawProductId);
          if (existingProd) {
            targetProd = {
              id: existingProd.id,
              nameEs: existingProd.nameEs,
              imageUrl: existingProd.imageUrl
            };
          }
        }

        if (!targetProd) {
          return NextResponse.json(
            { error: 'Selecione ou digite um produto válido.' },
            { status: 400 }
          );
        }

        for (const shipId of shipmentIds) {
          const prevQtyRes = await db.execute({
            sql: 'SELECT SUM(quantity) AS total_qty FROM shipment_items WHERE shipment_id = ?',
            args: [shipId]
          });
          const qty = Math.max(1, Number(prevQtyRes.rows[0]?.total_qty || 1));

          await db.execute({
            sql: 'DELETE FROM shipment_items WHERE shipment_id = ?',
            args: [shipId]
          });
          await db.execute({
            sql: `INSERT INTO shipment_items (
              id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [
              createUuid(),
              shipId,
              targetProd.id,
              targetProd.nameEs,
              targetProd.imageUrl,
              variantLabel,
              qty
            ]
          });
          await db.execute({
            sql: 'UPDATE shipments SET updated_at = ? WHERE id = ?',
            args: [nowIso, shipId]
          });
          updatedCount++;
        }
      }

      return NextResponse.json({
        ok: true,
        updatedCount,
        clearedDefaults
      });
    }

    // ACTION === 'SCAN'
    const csvEntries: CsvProductHint[] = Array.isArray(body.csvEntries) ? body.csvEntries : [];

    const byEmailCache = new Map<string, CachedProductMatch>();
    const byNameCache = new Map<string, CachedProductMatch>();

    const registerCacheMatch = (
      emailRaw: string | null | undefined,
      nameRaw: string | null | undefined,
      match: CachedProductMatch,
      overwrite = false
    ) => {
      if (!match.productName.trim()) return;
      if (match.productName.toLowerCase().includes('taladro')) return;

      const em = normalizeEmail(emailRaw);
      if (em && (overwrite || !byEmailCache.has(em))) {
        byEmailCache.set(em, match);
      }
      const nm = normalizePersonName(nameRaw);
      if (nm && (overwrite || !byNameCache.has(nm))) {
        byNameCache.set(nm, match);
      }
    };

    // 1. Cache Layer C (lowest priority): Existing Shopify shipments stored in LogiRutas DB
    const dbShopifyRows = await db.execute(`
      SELECT s.customer_email, s.customer_name, st.store_label,
             si.product_name_es_snapshot, si.product_image_snapshot, si.variant_label, si.quantity
      FROM shipments s
      JOIN shipment_items si ON si.shipment_id = s.id
      LEFT JOIN shopify_stores st ON st.id = s.shopify_store_id
      WHERE s.shopify_store_id IS NOT NULL
        AND s.id NOT LIKE 'ship-demo-%'
        AND LOWER(si.product_name_es_snapshot) NOT LIKE '%taladro%'
      ORDER BY s.created_at DESC
    `);

    let dbCachedCount = 0;
    for (const r of dbShopifyRows.rows) {
      const pName = String(r.product_name_es_snapshot || '').trim();
      if (!pName) continue;
      dbCachedCount++;
      registerCacheMatch(
        String(r.customer_email || ''),
        String(r.customer_name || ''),
        {
          productName: pName,
          variantLabel: r.variant_label ? String(r.variant_label) : null,
          quantity: Math.max(1, Number(r.quantity || 1)),
          imageUrl: r.product_image_snapshot ? String(r.product_image_snapshot) : null,
          sku: null,
          sourceLabel: `Banco LogiRutas (${r.store_label ? String(r.store_label) : 'Shopify'})`
        },
        false
      );
    }

    // 2. Cache Layer B (medium-high priority): Live query to connected Shopify stores (reads true lineItems directly from Shopify!)
    const stores = await listShopifyStores();
    const realStores = stores.filter(
      (st) => st.isActive && !isDemoToken(st.accessToken) && !isPendingOAuthToken(st.accessToken)
    );

    const storeScanSummary: Array<{
      storeLabel: string;
      shopDomain: string;
      status: 'ok' | 'offline';
      ordersFound: number;
      note?: string;
    }> = [];

    await Promise.all(
      realStores.map(async (store) => {
        try {
          const gqlPromise = shopifyAdminFetch<{
            data?: {
              orders?: {
                nodes?: Array<{
                  name?: string;
                  email?: string | null;
                  customer?: { displayName?: string | null } | null;
                  shippingAddress?: { name?: string | null } | null;
                  lineItems?: {
                    nodes?: Array<{
                      title?: string | null;
                      variantTitle?: string | null;
                      quantity?: number | null;
                      sku?: string | null;
                      image?: { url?: string | null } | null;
                    }>;
                  };
                }>;
              };
            };
          }>(store, '/graphql.json', {
            method: 'POST',
            body: JSON.stringify({
              query: `
                query RestoreScanOrders {
                  orders(first: 250, sortKey: CREATED_AT, reverse: true) {
                    nodes {
                      name
                      email
                      customer { displayName }
                      shippingAddress { name }
                      lineItems(first: 5) {
                        nodes {
                          title
                          variantTitle
                          quantity
                          sku
                          image { url }
                        }
                      }
                    }
                  }
                }
              `
            })
          });

          const timeoutPromise = new Promise<null>((resolve) =>
            setTimeout(() => resolve(null), 6500)
          );
          const gqlRes = await Promise.race([gqlPromise, timeoutPromise]);
          const nodes = gqlRes?.data?.orders?.nodes;

          if (!nodes) {
            storeScanSummary.push({
              storeLabel: store.storeLabel,
              shopDomain: store.shopDomain,
              status: 'offline',
              ordersFound: 0,
              note: 'Sem resposta ou loja encerrada'
            });
            return;
          }

          for (const ord of nodes) {
            const firstLi = ord.lineItems?.nodes?.[0];
            if (!firstLi?.title) continue;
            const totalQty = (ord.lineItems?.nodes || []).reduce(
              (acc, li) => acc + Math.max(1, Number(li.quantity || 1)),
              0
            );
            const varTitle =
              firstLi.variantTitle && firstLi.variantTitle !== 'Default Title'
                ? firstLi.variantTitle
                : null;
            registerCacheMatch(
              ord.email,
              ord.shippingAddress?.name || ord.customer?.displayName,
              {
                productName: firstLi.title.trim(),
                variantLabel: varTitle,
                quantity: totalQty || 1,
                imageUrl: firstLi.image?.url || null,
                sku: firstLi.sku || null,
                sourceLabel: `Shopify Conectada (${store.storeLabel})`
              },
              true
            );
          }

          storeScanSummary.push({
            storeLabel: store.storeLabel,
            shopDomain: store.shopDomain,
            status: 'ok',
            ordersFound: nodes.length
          });
        } catch (err) {
          storeScanSummary.push({
            storeLabel: store.storeLabel,
            shopDomain: store.shopDomain,
            status: 'offline',
            ordersFound: 0,
            note: err instanceof Error ? err.message.slice(0, 80) : 'Loja indisponível'
          });
        }
      })
    );

    // 3. Cache Layer A (highest priority): Uploaded Shopify CSV files (e.g. orders_export.csv from Mochildade or other stores)
    for (const entry of csvEntries) {
      if (!entry.productName?.trim()) continue;
      const parsed = entry.variantLabel
        ? { productName: entry.productName.trim(), variantLabel: entry.variantLabel.trim() }
        : splitShopifyTitleAndVariant(entry.productName);
      registerCacheMatch(
        entry.email,
        entry.customerName,
        {
          productName: parsed.productName,
          variantLabel: parsed.variantLabel,
          quantity: Math.max(1, Number(entry.quantity || 1)),
          imageUrl: null,
          sku: entry.sku || null,
          sourceLabel: entry.storeLabel
            ? `CSV Shopify (${entry.storeLabel})`
            : 'CSV Shopify Enviado'
        },
        true
      );
    }

    // 4. Scan all Appmax / Gateway / Manual shipments in LogiRutas
    const appmaxShipsRes = await db.execute(`
      SELECT s.id, s.tracking_code, s.gateway_order_id, s.shopify_order_number,
             s.customer_name, s.customer_email, s.order_created_at, s.created_at,
             (SELECT GROUP_CONCAT(
                si.quantity || 'x ' || si.product_name_es_snapshot ||
                COALESCE(' (' || NULLIF(si.variant_label, '') || ')', ''),
                ' | '
              )
              FROM shipment_items si
              WHERE si.shipment_id = s.id) AS current_products,
             (SELECT MAX(si.product_name_es_snapshot)
              FROM shipment_items si
              WHERE si.shipment_id = s.id) AS primary_product_name
      FROM shipments s
      WHERE s.id NOT LIKE 'ship-demo-%'
        AND (
          (s.gateway_order_id IS NOT NULL AND s.gateway_order_id != '')
          OR s.appmax_account_id IS NOT NULL
          OR s.shopify_store_id IS NULL
        )
      ORDER BY COALESCE(s.order_created_at, s.created_at) DESC
    `);

    const matchedOrders: Array<{
      shipmentId: string;
      orderRef: string;
      trackingCode: string;
      customerName: string;
      customerEmail: string;
      orderDateKey: string;
      currentProduct: string;
      detectedProductName: string;
      detectedVariant: string | null;
      detectedQuantity: number;
      detectedImageUrl: string | null;
      detectedSku: string | null;
      sourceLabel: string;
      needsUpdate: boolean;
    }> = [];

    const unmatchedByDateMap = new Map<
      string,
      {
        dateKey: string;
        totalOrders: number;
        taladroCount: number;
        productCounts: Map<string, number>;
        sampleCustomers: string[];
        shipmentIds: string[];
      }
    >();

    let totalScanned = 0;
    let totalCurrentlyTaladro = 0;

    for (const r of appmaxShipsRes.rows) {
      totalScanned++;
      const shipId = String(r.id);
      const orderRef = String(
        r.gateway_order_id || r.shopify_order_number || r.tracking_code || ''
      ).replace(/^#/, '');
      const trackingCode = String(r.tracking_code || '');
      const custName = String(r.customer_name || '');
      const rawEmail = String(r.customer_email || '');
      const cleanEmail = normalizeEmail(rawEmail);
      const cleanName = normalizePersonName(custName);
      const effectiveIso = String(r.order_created_at || r.created_at || '');
      const dateKey = effectiveIso ? effectiveIso.slice(0, 10) : 'Sem data';
      const currentProduct = String(r.current_products || 'Sem produto');
      const primaryProdName = String(r.primary_product_name || '');
      const isTaladro = currentProduct.toLowerCase().includes('taladro');
      if (isTaladro) totalCurrentlyTaladro++;

      const found =
        (cleanEmail ? byEmailCache.get(cleanEmail) : undefined) ||
        (cleanName ? byNameCache.get(cleanName) : undefined);

      if (found) {
        const sameTitle =
          primaryProdName.trim().toLowerCase() === found.productName.trim().toLowerCase();
        matchedOrders.push({
          shipmentId: shipId,
          orderRef,
          trackingCode,
          customerName: custName,
          customerEmail: cleanEmail,
          orderDateKey: dateKey,
          currentProduct,
          detectedProductName: found.productName,
          detectedVariant: found.variantLabel,
          detectedQuantity: found.quantity,
          detectedImageUrl: found.imageUrl,
          detectedSku: found.sku,
          sourceLabel: found.sourceLabel,
          needsUpdate: !sameTitle || isTaladro
        });
      } else {
        let grp = unmatchedByDateMap.get(dateKey);
        if (!grp) {
          grp = {
            dateKey,
            totalOrders: 0,
            taladroCount: 0,
            productCounts: new Map(),
            sampleCustomers: [],
            shipmentIds: []
          };
          unmatchedByDateMap.set(dateKey, grp);
        }
        grp.totalOrders++;
        if (isTaladro) grp.taladroCount++;
        const shortProd = primaryProdName || 'Sem produto';
        grp.productCounts.set(shortProd, (grp.productCounts.get(shortProd) || 0) + 1);
        if (grp.sampleCustomers.length < 3) {
          grp.sampleCustomers.push(
            custName && custName !== 'Cliente Appmax'
              ? `${custName} (#${orderRef})`
              : `#${orderRef}`
          );
        }
        grp.shipmentIds.push(shipId);
      }
    }

    const unmatchedDateGroups = Array.from(unmatchedByDateMap.values())
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .map((g) => ({
        dateKey: g.dateKey,
        totalOrders: g.totalOrders,
        taladroCount: g.taladroCount,
        currentProductsSummary: Array.from(g.productCounts.entries())
          .map(([name, cnt]) => `${cnt}x ${name}`)
          .join(' • '),
        sampleCustomers: g.sampleCustomers,
        shipmentIds: g.shipmentIds
      }));

    const catalogProducts = (await listProducts(true)).filter(
      (p) => !p.nameEs.toLowerCase().includes('taladro')
    );

    return NextResponse.json({
      ok: true,
      totalScanned,
      totalCurrentlyTaladro,
      dbCachedCount,
      csvHintsCount: csvEntries.length,
      storeScanSummary,
      matchedOrders,
      unmatchedDateGroups,
      catalogProducts
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao diagnosticar cache de produtos.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
