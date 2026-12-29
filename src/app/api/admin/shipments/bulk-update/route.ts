import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  getAppmaxAccountById,
  getProductById,
  getShopifyStoreById,
  listAppmaxAccounts
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { ALL_STATUSES, buildStatusTemplateEs } from '@/lib/constants/statuses';
import {
  recomputeShipmentEstimatedDates,
  scheduleHybridAutoEvents
} from '@/lib/automation/engine';
import { CountryCode, ShipmentStatus } from '@/lib/types';

const VALID_STATUS_SET = new Set<string>(ALL_STATUSES.map((s) => s.code));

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
      | 'APPMAX_ACCOUNT_ONLY' = body.targetScope || 'SELECTED';
    const saveAsStoreDefault = Boolean(body.saveAsStoreDefault);
    const saveAsAppmaxDefault = Boolean(body.saveAsAppmaxDefault);

    // 1. Optional inline quick-created global product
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
    const quantityOverride =
      body.quantity !== undefined && body.quantity !== null && String(body.quantity).trim() !== ''
        ? Math.max(1, Number(body.quantity) || 1)
        : undefined;

    const shippingModelId =
      body.shippingModelId && body.shippingModelId !== 'KEEP'
        ? String(body.shippingModelId).trim()
        : undefined;

    const countryCodeOverride: CountryCode | undefined =
      body.countryCode && body.countryCode !== 'KEEP'
        ? normalizeCountryCode(String(body.countryCode), 'AR')
        : undefined;

    const statusOverride: ShipmentStatus | undefined =
      body.currentStatus &&
      body.currentStatus !== 'KEEP' &&
      VALID_STATUS_SET.has(String(body.currentStatus))
        ? (String(body.currentStatus) as ShipmentStatus)
        : undefined;

    const partnerHandoffEnabled: boolean | undefined =
      typeof body.partnerHandoffEnabled === 'boolean' ? body.partnerHandoffEnabled : undefined;
    const absentRetryEnabled: boolean | undefined =
      typeof body.absentRetryEnabled === 'boolean' ? body.absentRetryEnabled : undefined;
    const autoProgressionOverride: boolean | undefined =
      typeof body.autoProgression === 'boolean' ? body.autoProgression : undefined;

    // 2a. Persist Shopify Store Default Preset if requested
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
        const nextDefCountry = countryCodeOverride || store.defaultCountry;
        const nextDefPartner =
          partnerHandoffEnabled !== undefined
            ? partnerHandoffEnabled
            : store.defaultPartnerHandoff;
        const nextDefAbsent =
          absentRetryEnabled !== undefined ? absentRetryEnabled : store.defaultAbsentRetry;

        await db.execute({
          sql: `UPDATE shopify_stores
                SET default_country = ?,
                    default_product_id = ?,
                    default_variant_label = ?,
                    default_shipping_model_id = ?,
                    default_partner_handoff = ?,
                    default_absent_retry = ?
                WHERE id = ?`,
          args: [
            nextDefCountry,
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

    // 2b. Persist Appmax Account Default Preset if requested
    let updatedAppmaxAccount = null;
    if (saveAsAppmaxDefault) {
      const targetAccIds =
        appmaxAccountId && appmaxAccountId !== 'ALL'
          ? [appmaxAccountId]
          : (await listAppmaxAccounts()).filter((a) => a.isActive).map((a) => a.id);

      for (const accId of targetAccIds) {
        const acc = await getAppmaxAccountById(accId);
        if (!acc) continue;
        const nextDefProd =
          resolvedProductId !== undefined ? resolvedProductId : acc.defaultProductId;
        const nextDefVar =
          variantLabelOverride !== undefined ? variantLabelOverride : acc.defaultVariantLabel;
        const nextDefModel =
          shippingModelId !== undefined ? shippingModelId : acc.defaultShippingModelId;
        const nextDefCountry = countryCodeOverride || acc.defaultCountry;
        const nextDefPartner =
          partnerHandoffEnabled !== undefined ? partnerHandoffEnabled : acc.defaultPartnerHandoff;
        const nextDefAbsent =
          absentRetryEnabled !== undefined ? absentRetryEnabled : acc.defaultAbsentRetry;

        await db.execute({
          sql: `UPDATE appmax_accounts
                SET default_country = ?,
                    default_product_id = ?,
                    default_variant_label = ?,
                    default_shipping_model_id = ?,
                    default_partner_handoff = ?,
                    default_absent_retry = ?
                WHERE id = ?`,
          args: [
            nextDefCountry,
            nextDefProd,
            nextDefVar,
            nextDefModel,
            nextDefPartner ? 1 : 0,
            nextDefAbsent ? 1 : 0,
            acc.id
          ]
        });
        if (accId === appmaxAccountId) {
          updatedAppmaxAccount = await getAppmaxAccountById(acc.id);
        }
      }
    }

    if (targetScope === 'APPMAX_ACCOUNT_ONLY') {
      return NextResponse.json({ ok: true, updatedCount: 0, appmaxAccount: updatedAppmaxAccount });
    }

    // 3. Collect target shipment IDs across any scope (Selected, Shopify Store, All Stores, Manual, or Appmax)
    let targetIds: string[] = [];
    if (targetScope === 'SELECTED' && Array.isArray(body.shipmentIds)) {
      targetIds = body.shipmentIds.map((x: unknown) => String(x)).filter(Boolean);
    } else if (targetScope === 'ALL_APPMAX') {
      if (appmaxAccountId && appmaxAccountId !== 'ALL') {
        const res = await db.execute({
          sql: "SELECT id FROM shipments WHERE appmax_account_id = ? AND id NOT LIKE 'ship-demo-%'",
          args: [appmaxAccountId]
        });
        targetIds = res.rows.map((r) => String(r.id));
      } else {
        const res = await db.execute(
          "SELECT id FROM shipments WHERE ((gateway_order_id IS NOT NULL AND gateway_order_id != '') OR appmax_account_id IS NOT NULL) AND id NOT LIKE 'ship-demo-%'"
        );
        targetIds = res.rows.map((r) => String(r.id));
      }
    } else if (targetScope === 'PENDING_IN_STORE') {
      if (shopifyStoreId && shopifyStoreId !== 'ALL' && shopifyStoreId !== 'MANUAL') {
        const res = await db.execute({
          sql: `SELECT id FROM shipments
                WHERE shopify_store_id = ?
                  AND (shopify_sync_status = 'PENDING_APPROVAL' OR shopify_sync_status = 'SYNC_ERROR')`,
          args: [shopifyStoreId]
        });
        targetIds = res.rows.map((r) => String(r.id));
      } else {
        const res = await db.execute(
          "SELECT id FROM shipments WHERE (shopify_sync_status = 'PENDING_APPROVAL' OR shopify_sync_status = 'SYNC_ERROR') AND id NOT LIKE 'ship-demo-%'"
        );
        targetIds = res.rows.map((r) => String(r.id));
      }
    } else if (targetScope === 'ALL_IN_STORE') {
      if (shopifyStoreId === 'MANUAL') {
        const res = await db.execute(
          "SELECT id FROM shipments WHERE shopify_store_id IS NULL AND id NOT LIKE 'ship-demo-%'"
        );
        targetIds = res.rows.map((r) => String(r.id));
      } else if (shopifyStoreId && shopifyStoreId !== 'ALL') {
        const res = await db.execute({
          sql: 'SELECT id FROM shipments WHERE shopify_store_id = ?',
          args: [shopifyStoreId]
        });
        targetIds = res.rows.map((r) => String(r.id));
      } else {
        const res = await db.execute(
          "SELECT id FROM shipments WHERE id NOT LIKE 'ship-demo-%'"
        );
        targetIds = res.rows.map((r) => String(r.id));
      }
    }

    // 4. Apply updates to each target shipment
    let updatedCount = 0;
    for (const shipId of targetIds) {
      const shipRowRes = await db.execute({
        sql: `SELECT id, country_code, city, state, neighborhood, current_status,
                     shipping_model_id, partner_handoff_enabled, absent_retry_enabled,
                     auto_progression, shopify_sync_status, delivered_at
              FROM shipments WHERE id = ?`,
        args: [shipId]
      });
      if (shipRowRes.rows.length === 0) continue;
      const row = shipRowRes.rows[0];

      const nextCountry = (countryCodeOverride || String(row.country_code || 'AR')) as CountryCode;
      const prevStatus = String(row.current_status) as ShipmentStatus;
      const nextStatus = statusOverride || prevStatus;
      const nextModel = shippingModelId || String(row.shipping_model_id);
      const nextPartner =
        partnerHandoffEnabled !== undefined
          ? partnerHandoffEnabled
          : Number(row.partner_handoff_enabled || 0) === 1;
      const nextAbsent =
        absentRetryEnabled !== undefined
          ? absentRetryEnabled
          : Number(row.absent_retry_enabled || 0) === 1;
      const nextAutoProg =
        autoProgressionOverride !== undefined
          ? autoProgressionOverride
          : Number(row.auto_progression ?? 1) === 1;
      const nextDeliveredAt =
        nextStatus === 'DELIVERED'
          ? row.delivered_at
            ? String(row.delivered_at)
            : nowIso
          : row.delivered_at
            ? String(row.delivered_at)
            : null;

      await db.execute({
        sql: `UPDATE shipments
              SET country_code = ?,
                  current_status = ?,
                  shipping_model_id = ?,
                  partner_handoff_enabled = ?,
                  absent_retry_enabled = ?,
                  auto_progression = ?,
                  delivered_at = ?,
                  updated_at = ?
              WHERE id = ?`,
        args: [
          nextCountry,
          nextStatus,
          nextModel,
          nextPartner ? 1 : 0,
          nextAbsent ? 1 : 0,
          nextAutoProg ? 1 : 0,
          nextDeliveredAt,
          nowIso,
          shipId
        ]
      });

      // Record a new tracking timeline event if currentStatus changed in bulk
      if (statusOverride && statusOverride !== prevStatus) {
        const tpl = buildStatusTemplateEs(statusOverride, {
          countryCode: nextCountry,
          city: String(row.city || 'Capital'),
          state: String(row.state || nextCountry),
          neighborhood: String(row.neighborhood || 'Centro')
        });
        await db.execute({
          sql: `INSERT INTO tracking_events (
            id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?)`,
          args: [
            createUuid(),
            shipId,
            statusOverride,
            tpl.titleEs,
            tpl.descriptionEs,
            tpl.locationLabel,
            nowIso,
            nowIso
          ]
        });
      }

      // Replace or update shipment_items if product, variant, or quantity was modified
      if (chosenProduct) {
        const qtyRes = await db.execute({
          sql: 'SELECT SUM(quantity) AS total_qty, MAX(variant_label) AS prev_var FROM shipment_items WHERE shipment_id = ?',
          args: [shipId]
        });
        const totalQty =
          quantityOverride || Math.max(1, Number(qtyRes.rows[0]?.total_qty || 1));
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
      } else if (variantLabelOverride !== undefined || quantityOverride !== undefined) {
        if (variantLabelOverride !== undefined && quantityOverride !== undefined) {
          await db.execute({
            sql: 'UPDATE shipment_items SET variant_label = ?, quantity = ? WHERE shipment_id = ?',
            args: [variantLabelOverride, quantityOverride, shipId]
          });
        } else if (variantLabelOverride !== undefined) {
          await db.execute({
            sql: 'UPDATE shipment_items SET variant_label = ? WHERE shipment_id = ?',
            args: [variantLabelOverride, shipId]
          });
        } else if (quantityOverride !== undefined) {
          await db.execute({
            sql: 'UPDATE shipment_items SET quantity = ? WHERE shipment_id = ?',
            args: [quantityOverride, shipId]
          });
        }
      }

      await recomputeShipmentEstimatedDates(shipId);

      const syncSt = String(row.shopify_sync_status || 'MANUAL');
      if (nextAutoProg && syncSt !== 'PENDING_APPROVAL') {
        await scheduleHybridAutoEvents(shipId).catch(() => {});
      }

      updatedCount++;
    }

    return NextResponse.json({
      ok: true,
      updatedCount,
      store: updatedStore,
      appmaxAccount: updatedAppmaxAccount
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro na atualização em massa.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
