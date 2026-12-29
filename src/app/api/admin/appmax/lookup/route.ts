import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  getAppmaxAccountById,
  listAppmaxAccounts
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { extractOrderDateHintsFromText } from '@/lib/utils/dates';
import { fetchAppmaxOrderById } from '@/lib/appmax/client';
import {
  AppmaxBatchPresetOverrides,
  ensureOfflineShipmentForAppmaxId,
  extractAppmaxOrderPreview,
  findMatchingShipmentForAppmaxPreview,
  importAppmaxOrderPayload
} from '@/lib/appmax/sync';
import { AppmaxAccount } from '@/lib/types';

async function findOrderAcrossAccounts(
  accounts: AppmaxAccount[],
  orderId: string,
  preferredAccountId?: string
): Promise<
  | { found: true; account: AppmaxAccount; apiOrder: Record<string, unknown> }
  | { found: false; isNotFound404: boolean; error: string }
> {
  if (accounts.length === 0) {
    return {
      found: false,
      isNotFound404: true,
      error: 'Nenhuma API Appmax conectada — guia será gerada para exportação CSV.'
    };
  }

  if (preferredAccountId && preferredAccountId !== 'ALL') {
    const preferred = accounts.find((a) => a.id === preferredAccountId);
    if (preferred) {
      try {
        const apiOrder = await fetchAppmaxOrderById(preferred, orderId);
        return { found: true, account: preferred, apiOrder };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.toLowerCase().includes('(404)')) {
          return { found: false, isNotFound404: false, error: `${preferred.accountLabel}: ${msg}` };
        }
      }
    }
  }

  const remaining =
    preferredAccountId && preferredAccountId !== 'ALL'
      ? accounts.filter((a) => a.id !== preferredAccountId)
      : accounts;

  if (remaining.length > 0) {
    const attempts = await Promise.allSettled(
      remaining.map(async (acc) => {
        const apiOrder = await fetchAppmaxOrderById(acc, orderId);
        return { acc, apiOrder };
      })
    );

    for (const attempt of attempts) {
      if (attempt.status === 'fulfilled') {
        return {
          found: true,
          account: attempt.value.acc,
          apiOrder: attempt.value.apiOrder
        };
      }
    }

    const non404Errors: string[] = [];
    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      if (attempt.status === 'rejected') {
        const msg =
          attempt.reason instanceof Error ? attempt.reason.message : String(attempt.reason);
        if (!msg.toLowerCase().includes('(404)')) {
          non404Errors.push(`${remaining[i].accountLabel}: ${msg}`);
        }
      }
    }

    if (non404Errors.length > 0) {
      return { found: false, isNotFound404: false, error: non404Errors.join(' | ') };
    }
  }

  const checkedLabels = accounts.map((a) => `"${a.merchantName || a.accountLabel}"`).join(', ');
  return {
    found: false,
    isNotFound404: true,
    error: `Loja deste ID sem API conectada (${checkedLabels}) — guia criada p/ CSV`
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, idx: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function POST(req: NextRequest) {
  try {
    const allAccounts = await listAppmaxAccounts();
    const activeAccounts = allAccounts.filter((a) => a.isActive);

    const body = await req.json();
    const rawIds = String(body.orderIds || '');
    const clientHints =
      body.orderDateHints && typeof body.orderDateHints === 'object'
        ? (body.orderDateHints as Record<string, string>)
        : {};
    const orderDateHints: Record<string, string> = {
      ...extractOrderDateHintsFromText(rawIds),
      ...clientHints
    };
    const parsedIds = Array.from(
      new Set(
        rawIds
          .split(/[\s,;|\n"']+/)
          .map((s) => s.trim().replace(/^#/, ''))
          .filter((s) => /^\d{5,15}$/.test(s))
      )
    );

    if (parsedIds.length === 0) {
      return NextResponse.json(
        { error: 'Informe ou cole ao menos 1 ID numérico de pedido da Appmax (ex: 137661957).' },
        { status: 400 }
      );
    }

    const previewOnly = body.previewOnly === true;
    const preferredAccountId = body.accountId ? String(body.accountId).trim() : undefined;
    const sendEmailOverride = typeof body.sendEmail === 'boolean' ? body.sendEmail : undefined;
    const pushTrackingOverride =
      typeof body.pushTracking === 'boolean' ? body.pushTracking : undefined;
    const pushValueMode: 'CODE' | 'LINK' = body.pushValueMode === 'LINK' ? 'LINK' : 'CODE';
    const allowOfflineFallback = body.allowOfflineFallback !== false;

    const rawPresets =
      body.presets && typeof body.presets === 'object'
        ? (body.presets as Record<string, unknown>)
        : null;

    let createdProductId: string | null = null;
    const presetOverrides: AppmaxBatchPresetOverrides = {};
    const db = await getDb();

    if (rawPresets) {
      if (rawPresets.countryCode && rawPresets.countryCode !== 'AUTO') {
        presetOverrides.countryCode = normalizeCountryCode(String(rawPresets.countryCode), 'AR');
      }
      if (rawPresets.shippingModelId && rawPresets.shippingModelId !== 'KEEP') {
        presetOverrides.shippingModelId = String(rawPresets.shippingModelId).trim();
      }
      if (typeof rawPresets.partnerHandoffEnabled === 'boolean') {
        presetOverrides.partnerHandoffEnabled = rawPresets.partnerHandoffEnabled;
      }
      if (typeof rawPresets.absentRetryEnabled === 'boolean') {
        presetOverrides.absentRetryEnabled = rawPresets.absentRetryEnabled;
      }
      if (rawPresets.variantLabel !== undefined) {
        presetOverrides.variantLabel = String(rawPresets.variantLabel || '').trim() || null;
      }
      if (typeof rawPresets.applyPresetsToExisting === 'boolean') {
        presetOverrides.applyPresetsToExisting = rawPresets.applyPresetsToExisting;
      }
    }

    if (!previewOnly && rawPresets) {
      const nowIso = new Date().toISOString();

      if (
        rawPresets.productId === 'NEW' &&
        rawPresets.customProductNameEs &&
        String(rawPresets.customProductNameEs).trim()
      ) {
        const customName = String(rawPresets.customProductNameEs).trim();
        const customImg = rawPresets.customProductImageUrl
          ? String(rawPresets.customProductImageUrl).trim() || null
          : null;
        const customVar = presetOverrides.variantLabel || '';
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
        createdProductId = newProdId;
        presetOverrides.productId = newProdId;
      } else if (
        rawPresets.productId &&
        rawPresets.productId !== 'KEEP' &&
        rawPresets.productId !== 'NEW'
      ) {
        presetOverrides.productId = String(rawPresets.productId).trim();
      }

      if (rawPresets.saveAsAccountDefault && activeAccounts.length > 0) {
        const targetAccIds =
          preferredAccountId && preferredAccountId !== 'ALL'
            ? [preferredAccountId]
            : activeAccounts.map((a) => a.id);

        for (const accId of targetAccIds) {
          const acc = await getAppmaxAccountById(accId);
          if (!acc) continue;
          await db.execute({
            sql: `UPDATE appmax_accounts
                  SET default_country = ?,
                      default_shipping_model_id = ?,
                      default_product_id = ?,
                      default_variant_label = ?,
                      default_partner_handoff = ?,
                      default_absent_retry = ?
                  WHERE id = ?`,
            args: [
              presetOverrides.countryCode || acc.defaultCountry,
              presetOverrides.shippingModelId || acc.defaultShippingModelId,
              presetOverrides.productId !== undefined
                ? presetOverrides.productId
                : acc.defaultProductId,
              presetOverrides.variantLabel !== undefined
                ? presetOverrides.variantLabel
                : acc.defaultVariantLabel,
              (presetOverrides.partnerHandoffEnabled ?? acc.defaultPartnerHandoff) ? 1 : 0,
              (presetOverrides.absentRetryEnabled ?? acc.defaultAbsentRetry) ? 1 : 0,
              acc.id
            ]
          });
        }
      }
    }

    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;

    const fallbackAcc =
      (preferredAccountId && preferredAccountId !== 'ALL'
        ? activeAccounts.find((a) => a.id === preferredAccountId)
        : null) ||
      activeAccounts[0] ||
      null;

    const batchSlice = parsedIds.slice(0, 200);

    const results = await mapWithConcurrency(batchSlice, 3, async (orderId) => {
      const lookup = await findOrderAcrossAccounts(activeAccounts, orderId, preferredAccountId);

      // If order wasn't found via connected Appmax API token (e.g. belongs to another store in the same Appmax login)
      if (!lookup.found) {
        // Check if this orderId already exists in our shipments DB
        const localRes = await db.execute({
          sql: `SELECT id, tracking_code, customer_name, customer_email, customer_document, country_code, appmax_sync_status
                FROM shipments
                WHERE gateway_order_id = ?
                LIMIT 1`,
          args: [orderId]
        });

        if (localRes.rows.length > 0) {
          const lr = localRes.rows[0];
          if (orderDateHints[orderId]) {
            await db
              .execute({
                sql: 'UPDATE shipments SET order_created_at = COALESCE(order_created_at, ?) WHERE id = ?',
                args: [orderDateHints[orderId], String(lr.id)]
              })
              .catch(() => {});
          }
          const code = String(lr.tracking_code);
          const cName = String(lr.customer_name || `Pedido #${orderId}`);
          const cEmail =
            lr.customer_email && String(lr.customer_email) !== 'cliente@comprador.com'
              ? String(lr.customer_email)
              : '';
          const cDoc = lr.customer_document ? String(lr.customer_document) : null;

          return {
            orderId,
            ok: true,
            foundInApi: false,
            offlineFallback: true,
            shipmentId: String(lr.id),
            created: false,
            linkedExisting: true,
            trackingCode: code,
            customerName: cName,
            customerEmail: cEmail,
            customerDocument: cDoc,
            appmaxSynced: String(lr.appmax_sync_status || '') === 'SYNCED',
            preview: {
              orderId,
              status: 'Já no painel',
              shopifyOrderIdFromMeta: null,
              customerName: cName,
              customerEmail: cEmail,
              customerPhone: null,
              customerDocument: cDoc,
              countryCode: String(lr.country_code || presetOverrides.countryCode || 'AR'),
              addressSummary: 'Guia já existente no painel',
              productsSummary: 'Produto vinculado',
              alreadyImported: true,
              existingTrackingCode: code,
              matchReason: 'Painel',
              appmaxSyncStatus: lr.appmax_sync_status ? String(lr.appmax_sync_status) : null
            }
          };
        }

        if (!allowOfflineFallback) {
          return {
            orderId,
            ok: false,
            error: lookup.error
          };
        }

        // Guarantee 100% of CSV orders get a guide (even if from another store without API token connected!)
        if (previewOnly) {
          return {
            orderId,
            ok: true,
            foundInApi: false,
            offlineFallback: true,
            customerName: `Pedido #${orderId}`,
            customerEmail: '',
            customerDocument: null,
            preview: {
              orderId,
              status: 'Outra loja (gerar guia p/ CSV)',
              shopifyOrderIdFromMeta: null,
              customerName: `Pedido #${orderId}`,
              customerEmail: '',
              customerPhone: null,
              customerDocument: null,
              countryCode: presetOverrides.countryCode || fallbackAcc?.defaultCountry || 'AR',
              addressSummary: 'Loja sem API conectada — criará guia + link p/ CSV',
              productsSummary: 'Produto padrão escolhido',
              alreadyImported: false,
              existingTrackingCode: null,
              matchReason: null,
              appmaxSyncStatus: null
            }
          };
        }

        const offlineCreated = await ensureOfflineShipmentForAppmaxId(
          orderId,
          fallbackAcc,
          presetOverrides,
          orderDateHints[orderId] || null
        );
        return {
          orderId,
          ok: true,
          foundInApi: false,
          offlineFallback: true,
          shipmentId: offlineCreated.shipmentId,
          created: offlineCreated.created,
          linkedExisting: offlineCreated.linkedExisting,
          trackingCode: offlineCreated.trackingCode,
          customerName: offlineCreated.customerName,
          customerEmail: offlineCreated.customerEmail,
          customerDocument: offlineCreated.customerDocument,
          emailSent: false,
          appmaxSynced: offlineCreated.appmaxSynced
        };
      }

      const { account, apiOrder } = lookup;

      if (previewOnly) {
        const preview = extractAppmaxOrderPreview(
          apiOrder,
          presetOverrides.countryCode || account.defaultCountry
        );
        if (preview.orderCreatedAt) {
          await db
            .execute({
              sql: 'UPDATE shipments SET order_created_at = ? WHERE gateway_order_id = ?',
              args: [preview.orderCreatedAt, orderId]
            })
            .catch(() => {});
        }
        const match = await findMatchingShipmentForAppmaxPreview(preview);
        return {
          orderId,
          ok: true,
          foundInApi: true,
          matchedAccountId: account.id,
          matchedStoreLabel: account.merchantName || account.accountLabel,
          customerName: preview.customerName,
          customerEmail:
            preview.customerEmail !== 'cliente@comprador.com' ? preview.customerEmail : '',
          customerDocument: preview.customerDocument,
          preview: {
            ...preview,
            ...match
          }
        };
      }

      try {
        const imported = await importAppmaxOrderPayload(account, apiOrder, {
          fallbackOrigin: origin,
          forceSendEmail:
            sendEmailOverride !== undefined ? sendEmailOverride : account.autoSendEmail,
          forcePushTracking:
            pushTrackingOverride !== undefined ? pushTrackingOverride : account.autoPushTracking,
          pushValueMode,
          presetOverrides,
          orderDateHintIso: orderDateHints[orderId] || null
        });
        return {
          orderId,
          ok: true,
          foundInApi: true,
          matchedAccountId: account.id,
          matchedStoreLabel: account.merchantName || account.accountLabel,
          shipmentId: imported.shipmentId,
          created: imported.created,
          linkedExisting: imported.linkedExisting,
          trackingCode: imported.trackingCode,
          customerName: imported.customerName,
          customerEmail:
            imported.customerEmail !== 'cliente@comprador.com' ? imported.customerEmail : '',
          customerDocument: imported.customerDocument,
          emailSent: imported.emailSent,
          appmaxSynced: imported.appmaxSynced,
          error: imported.appmaxError
        };
      } catch (err) {
        // Even if API push/import hit an unexpected error, still ensure a local guide exists so the CSV never misses a row!
        if (allowOfflineFallback) {
          const fallbackGuide = await ensureOfflineShipmentForAppmaxId(
            orderId,
            account,
            presetOverrides
          );
          return {
            orderId,
            ok: true,
            foundInApi: true,
            matchedAccountId: account.id,
            matchedStoreLabel: account.merchantName || account.accountLabel,
            shipmentId: fallbackGuide.shipmentId,
            created: fallbackGuide.created,
            linkedExisting: fallbackGuide.linkedExisting,
            trackingCode: fallbackGuide.trackingCode,
            customerName: fallbackGuide.customerName,
            customerEmail: fallbackGuide.customerEmail,
            customerDocument: fallbackGuide.customerDocument,
            emailSent: false,
            appmaxSynced: false,
            error: err instanceof Error ? err.message : 'Guia gerada localmente'
          };
        }
        return {
          orderId,
          ok: false,
          matchedAccountId: account.id,
          matchedStoreLabel: account.merchantName || account.accountLabel,
          error: err instanceof Error ? err.message : 'Erro ao sincronizar pedido via API Appmax.'
        };
      }
    });

    return NextResponse.json({
      ok: true,
      previewOnly,
      createdProductId,
      total: results.length,
      foundCount: results.filter((r) => r.ok).length,
      apiFoundCount: results.filter((r) => r.ok && 'foundInApi' in r && r.foundInApi).length,
      importedCount: results.filter((r) => r.ok && 'created' in r && r.created).length,
      linkedCount: results.filter((r) => r.ok && 'linkedExisting' in r && r.linkedExisting).length,
      syncedCount: results.filter((r) => r.ok && 'appmaxSynced' in r && r.appmaxSynced).length,
      results
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro na busca unificada da API Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
