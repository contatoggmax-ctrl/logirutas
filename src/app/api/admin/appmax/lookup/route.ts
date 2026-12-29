import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  getAppmaxAccountById,
  listAppmaxAccounts
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { fetchAppmaxOrderById } from '@/lib/appmax/client';
import {
  AppmaxBatchPresetOverrides,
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
  | { found: false; error: string }
> {
  // If user selected a specific Appmax account tab, try it first before fanning out
  if (preferredAccountId && preferredAccountId !== 'ALL') {
    const preferred = accounts.find((a) => a.id === preferredAccountId);
    if (preferred) {
      try {
        const apiOrder = await fetchAppmaxOrderById(preferred, orderId);
        return { found: true, account: preferred, apiOrder };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.toLowerCase().includes('(404)')) {
          return { found: false, error: `${preferred.accountLabel}: ${msg}` };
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
      return { found: false, error: non404Errors.join(' | ') };
    }
  }

  const checkedLabels = accounts.map((a) => `"${a.accountLabel}"`).join(', ');
  return {
    found: false,
    error: `Não encontrado nas lojas conectadas (${checkedLabels}). Conecte o Client ID + Secret da loja deste pedido em API → Credenciais na Appmax.`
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
    if (activeAccounts.length === 0) {
      return NextResponse.json(
        { error: 'Conecte ao menos uma credencial de API da Appmax (Client ID + Secret) primeiro.' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const rawIds = String(body.orderIds || '');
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

    // Resolve batch preset overrides (including optional inline global product creation)
    const rawPresets =
      body.presets && typeof body.presets === 'object'
        ? (body.presets as Record<string, unknown>)
        : null;

    let createdProductId: string | null = null;
    const presetOverrides: AppmaxBatchPresetOverrides = {};

    if (!previewOnly && rawPresets) {
      const db = await getDb();
      const nowIso = new Date().toISOString();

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

      // Optionally persist presets onto selected Appmax account (or all active accounts if ALL)
      if (rawPresets.saveAsAccountDefault) {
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

    const batchSlice = parsedIds.slice(0, 100);

    const results = await mapWithConcurrency(batchSlice, 4, async (orderId) => {
      const lookup = await findOrderAcrossAccounts(activeAccounts, orderId, preferredAccountId);
      if (!lookup.found) {
        return {
          orderId,
          ok: false,
          error: lookup.error
        };
      }

      const { account, apiOrder } = lookup;

      if (previewOnly) {
        const preview = extractAppmaxOrderPreview(
          apiOrder,
          (rawPresets?.countryCode && rawPresets.countryCode !== 'AUTO'
            ? normalizeCountryCode(String(rawPresets.countryCode), account.defaultCountry)
            : account.defaultCountry)
        );
        const match = await findMatchingShipmentForAppmaxPreview(preview);
        return {
          orderId,
          ok: true,
          matchedAccountId: account.id,
          matchedStoreLabel: account.accountLabel,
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
          presetOverrides
        });
        return {
          orderId,
          ok: true,
          matchedAccountId: account.id,
          matchedStoreLabel: account.accountLabel,
          shipmentId: imported.shipmentId,
          created: imported.created,
          linkedExisting: imported.linkedExisting,
          trackingCode: imported.trackingCode,
          emailSent: imported.emailSent,
          appmaxSynced: imported.appmaxSynced,
          error: imported.appmaxError
        };
      } catch (err) {
        return {
          orderId,
          ok: false,
          matchedAccountId: account.id,
          matchedStoreLabel: account.accountLabel,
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
