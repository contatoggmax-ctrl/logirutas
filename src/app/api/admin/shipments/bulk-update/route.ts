import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  getAppmaxAccountById,
  getProductById,
  getShopifyStoreById
} from '@/lib/db/queries';
import {
  recomputeShipmentEstimatedDates,
  scheduleHybridAutoEvents
} from '@/lib/automation/engine';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();
    const nowIso = new Date().toISOString();

    const shopifyStoreId = body.shopifyStoreId ? String(body.shopifyStoreId).trim() : '';
    const appmaxAccountId = body.appmaxAccountId ? String(body.appmaxAccountId).trim() : '';
    const targetScope:
      | 'SELECTED'
      | 'PENDING_IN_STORE'
      | 'ALL_IN_STORE'
      | 'STORE_ONLY'
      | 'ALL_APPMAX'
      | 'APPMAX_ACCOUNT_ONLY' = body.targetScope || 'ALL_IN_STORE';
    const saveAsStoreDefault = Boolean(body.saveAsStoreDefault);
    const saveAsAppmaxDefault = Boolean(body.saveAsAppmaxDefault);

    // Optional inline quick-created product (if user typed a new product name + photo directly in the bulk panel)
    let resolvedProductId: string | null | undefined =
      body.productId === 'KEEP'
        ? undefined
        : body.productId === 'ORIGINAL_SHOPIFY' || body.productId === ''
          ? null
          : body.productId
            ? String(body.productId).trim()
            : undefined;

    if (body.customProductNameEs && String(body.customProductNameEs).trim()) {
      const customName = String(body.customProductNameEs).trim();
      const customImg = body.customProductImageUrl
        ? String(body.customProductImageUrl).trim() || null
        : null;
      const customVar = body.variantLabel ? String(body.variantLabel).trim() : '';
      const newProdId = createUuid();
      await db.execute({
        sql: `INSERT INTO products (
          id, shopify_store_id, shopify_product_id, name_es, internal_name_pt, sku, image_url,
          variants_json, is_active, created_at, updated_at
        ) VALUES (?, NULL, NULL, ?, ?, NULL, ?, ?, 1, ?, ?)`,
        args: [
          newProdId,
          customName,
          customName,
          customImg,
          JSON.stringify(customVar ? [customVar] : []),
          nowIso,
          nowIso
        ]
      });
      resolvedProductId = newProdId;
    }

    const chosenProduct =
      resolvedProductId && resolvedProductId !== 'KEEP'
        ? await getProductById(resolvedProductId)
        : null;

    const variantLabelOverride =
      body.variantLabel !== undefined ? String(body.variantLabel || '').trim() || null : undefined;
    const shippingModelId =
      body.shippingModelId && body.shippingModelId !== 'KEEP'
        ? String(body.shippingModelId).trim()
        : undefined;
    const partnerHandoffEnabled: boolean | undefined =
      typeof body.partnerHandoffEnabled === 'boolean' ? body.partnerHandoffEnabled : undefined;
    const absentRetryEnabled: boolean | undefined =
      typeof body.absentRetryEnabled === 'boolean' ? body.absentRetryEnabled : undefined;

    // 1. Persist Store Default Preset if requested
    let updatedStore = null;
    if (
      saveAsStoreDefault &&
      shopifyStoreId &&
      shopifyStoreId !== 'ALL' &&
      shopifyStoreId !== 'MANUAL'
    ) {
      const store = await getShopifyStoreById(shopifyStoreId);
      if (store) {
        const nextDefProd =
          resolvedProductId !== undefined ? resolvedProductId : store.defaultProductId;
        const nextDefVar =
          variantLabelOverride !== undefined ? variantLabelOverride : store.defaultVariantLabel;
        const nextDefModel =
          shippingModelId !== undefined ? shippingModelId : store.defaultShippingModelId;
        const nextDefPartner =
          partnerHandoffEnabled !== undefined
            ? partnerHandoffEnabled
            : store.defaultPartnerHandoff;
        const nextDefAbsent =
          absentRetryEnabled !== undefined ? absentRetryEnabled : store.defaultAbsentRetry;

        await db.execute({
          sql: `UPDATE shopify_stores
                SET default_product_id = ?,
                    default_variant_label = ?,
                    default_shipping_model_id = ?,
                    default_partner_handoff = ?,
                    default_absent_retry = ?
                WHERE id = ?`,
          args: [
            nextDefProd,
            nextDefVar,
            nextDefModel,
            nextDefPartner ? 1 : 0,
            nextDefAbsent ? 1 : 0,
            store.id
          ]
        });
        updatedStore = await getShopifyStoreById(store.id);
      }
    }

    if (targetScope === 'STORE_ONLY') {
      return NextResponse.json({ ok: true, updatedCount: 0, store: updatedStore });
    }

    // 1b. Persist Appmax Account Default Preset if requested
    let updatedAppmaxAccount = null;
    if (saveAsAppmaxDefault && appmaxAccountId && appmaxAccountId !== 'ALL') {
      const acc = await getAppmaxAccountById(appmaxAccountId);
      if (acc) {
        const nextDefProd =
          resolvedProductId !== undefined ? resolvedProductId : acc.defaultProductId;
        const nextDefVar =
          variantLabelOverride !== undefined ? variantLabelOverride : acc.defaultVariantLabel;
        const nextDefModel =
          shippingModelId !== undefined ? shippingModelId : acc.defaultShippingModelId;
        const nextDefPartner =
          partnerHandoffEnabled !== undefined ? partnerHandoffEnabled : acc.defaultPartnerHandoff;
        const nextDefAbsent =
          absentRetryEnabled !== undefined ? absentRetryEnabled : acc.defaultAbsentRetry;

        await db.execute({
          sql: `UPDATE appmax_accounts
                SET default_product_id = ?,
                    default_variant_label = ?,
                    default_shipping_model_id = ?,
                    default_partner_handoff = ?,
                    default_absent_retry = ?
                WHERE id = ?`,
          args: [
            nextDefProd,
            nextDefVar,
            nextDefModel,
            nextDefPartner ? 1 : 0,
            nextDefAbsent ? 1 : 0,
            acc.id
          ]
        });
        updatedAppmaxAccount = await getAppmaxAccountById(acc.id);
      }
    }

    if (targetScope === 'APPMAX_ACCOUNT_ONLY') {
      return NextResponse.json({ ok: true, updatedCount: 0, appmaxAccount: updatedAppmaxAccount });
    }

    // 2. Collect target shipment IDs
    let targetIds: string[] = [];
    if (targetScope === 'SELECTED' && Array.isArray(body.shipmentIds)) {
      targetIds = body.shipmentIds.map((x: unknown) => String(x));
    } else if (targetScope === 'ALL_APPMAX') {
      if (appmaxAccountId && appmaxAccountId !== 'ALL') {
        const res = await db.execute({
          sql: 'SELECT id FROM shipments WHERE appmax_account_id = ?',
          args: [appmaxAccountId]
        });
        targetIds = res.rows.map((r) => String(r.id));
      } else {
        const res = await db.execute(
          "SELECT id FROM shipments WHERE (gateway_order_id IS NOT NULL AND gateway_order_id != '') OR appmax_account_id IS NOT NULL"
        );
        targetIds = res.rows.map((r) => String(r.id));
      }
    } else if (shopifyStoreId && shopifyStoreId !== 'ALL') {
      if (shopifyStoreId === 'MANUAL') {
        const res = await db.execute('SELECT id FROM shipments WHERE shopify_store_id IS NULL');
        targetIds = res.rows.map((r) => String(r.id));
      } else if (targetScope === 'PENDING_IN_STORE') {
        const res = await db.execute({
          sql: `SELECT id FROM shipments
                WHERE shopify_store_id = ?
                  AND (shopify_sync_status = 'PENDING_APPROVAL' OR shopify_sync_status = 'SYNC_ERROR')`,
          args: [shopifyStoreId]
        });
        targetIds = res.rows.map((r) => String(r.id));
      } else {
        const res = await db.execute({
          sql: 'SELECT id FROM shipments WHERE shopify_store_id = ?',
          args: [shopifyStoreId]
        });
        targetIds = res.rows.map((r) => String(r.id));
      }
    }

    // 3. Apply updates to each target shipment
    let updatedCount = 0;
    for (const shipId of targetIds) {
      const shipRowRes = await db.execute({
        sql: 'SELECT id, shipping_model_id, partner_handoff_enabled, absent_retry_enabled, auto_progression, shopify_sync_status FROM shipments WHERE id = ?',
        args: [shipId]
      });
      if (shipRowRes.rows.length === 0) continue;
      const row = shipRowRes.rows[0];

      const nextModel = shippingModelId || String(row.shipping_model_id);
      const nextPartner =
        partnerHandoffEnabled !== undefined
          ? partnerHandoffEnabled
          : Number(row.partner_handoff_enabled || 0) === 1;
      const nextAbsent =
        absentRetryEnabled !== undefined
          ? absentRetryEnabled
          : Number(row.absent_retry_enabled || 0) === 1;

      await db.execute({
        sql: `UPDATE shipments
              SET shipping_model_id = ?,
                  partner_handoff_enabled = ?,
                  absent_retry_enabled = ?,
                  updated_at = ?
              WHERE id = ?`,
        args: [nextModel, nextPartner ? 1 : 0, nextAbsent ? 1 : 0, nowIso, shipId]
      });

      // Replace shipment_items if a catalog/custom product was selected
      if (chosenProduct) {
        const qtyRes = await db.execute({
          sql: 'SELECT SUM(quantity) AS total_qty, MAX(variant_label) AS prev_var FROM shipment_items WHERE shipment_id = ?',
          args: [shipId]
        });
        const totalQty = Math.max(1, Number(qtyRes.rows[0]?.total_qty || 1));
        const prevVar = qtyRes.rows[0]?.prev_var ? String(qtyRes.rows[0].prev_var) : null;
        const finalVar =
          variantLabelOverride !== undefined
            ? variantLabelOverride
            : prevVar || chosenProduct.variants[0] || null;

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
            chosenProduct.id,
            chosenProduct.nameEs,
            chosenProduct.imageUrl,
            finalVar,
            totalQty
          ]
        });
      }

      await recomputeShipmentEstimatedDates(shipId);

      // Refresh scheduled events if auto_progression is active and already synced/manual
      const syncSt = String(row.shopify_sync_status || 'MANUAL');
      if (Number(row.auto_progression) === 1 && syncSt !== 'PENDING_APPROVAL') {
        await scheduleHybridAutoEvents(shipId).catch(() => {});
      }

      updatedCount++;
    }

    return NextResponse.json({
      ok: true,
      updatedCount,
      store: updatedStore
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro na atualização em massa.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
