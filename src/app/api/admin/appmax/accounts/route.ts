import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  createUuid,
  getAppmaxAccountById,
  listAppmaxAccounts,
  listProducts,
  listShippingModels
} from '@/lib/db/queries';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { fetchAppmaxMerchantInfo, probeAppmaxCredentials } from '@/lib/appmax/client';

export async function GET() {
  let [accounts, shippingModels, products] = await Promise.all([
    listAppmaxAccounts(),
    listShippingModels(true),
    listProducts(true)
  ]);

  // Auto-identify the real Appmax store (merchant_id & merchant_name) for any account missing it
  const missingIdentity = accounts.filter((a) => a.isActive && (!a.merchantId || !a.merchantName));
  if (missingIdentity.length > 0) {
    await Promise.allSettled(missingIdentity.map((a) => fetchAppmaxMerchantInfo(a)));
    accounts = await listAppmaxAccounts();
  }

  const sanitized = accounts.map((a) => ({
    ...a,
    clientSecret: a.clientSecret ? '••••••••' : '',
    accessToken: a.accessToken ? '••••••••' : null
  }));

  return NextResponse.json({ accounts: sanitized, shippingModels, products });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawLabel = String(body.accountLabel || '').trim();
    const clientId = String(body.clientId || '').trim();
    const clientSecret = String(body.clientSecret || '').trim();
    const externalId = body.externalId ? String(body.externalId).trim() : null;
    const webhookSecret = body.webhookSecret ? String(body.webhookSecret).trim() : '';
    const environment = body.environment === 'sandbox' ? 'sandbox' : 'production';
    const defaultCountry = normalizeCountryCode(body.defaultCountry, 'AR');

    if (!clientId || !clientSecret) {
      return NextResponse.json(
        { error: 'Informe o Client ID e o Secret da loja Appmax.' },
        { status: 400 }
      );
    }

    // Validate OAuth2 credentials & discover official Appmax store ID + name BEFORE saving
    const probed = await probeAppmaxCredentials(clientId, clientSecret, environment);

    const db = await getDb();
    const nowIso = new Date().toISOString();

    // Backfill merchant_id on existing accounts if any are still NULL so duplicate check never misses!
    const currentAccounts = await listAppmaxAccounts();
    const unhydrated = currentAccounts.filter((a) => a.isActive && !a.merchantId);
    if (unhydrated.length > 0) {
      await Promise.allSettled(unhydrated.map((a) => fetchAppmaxMerchantInfo(a)));
    }

    // Anti-duplication check: match by same Client ID OR same official Appmax Merchant ID!
    const existingRes = probed.merchantId
      ? await db.execute({
          sql: `SELECT id, account_label FROM appmax_accounts
                WHERE client_id = ? OR (merchant_id = ? AND environment = ?)
                ORDER BY created_at ASC
                LIMIT 1`,
          args: [clientId, probed.merchantId, environment]
        })
      : await db.execute({
          sql: 'SELECT id, account_label FROM appmax_accounts WHERE client_id = ? LIMIT 1',
          args: [clientId]
        });

    const autoOfficialLabel = probed.merchantName
      ? probed.merchantId
        ? `${probed.merchantName} (#${probed.merchantId})`
        : probed.merchantName
      : 'Appmax Principal';

    const resolvedLabel =
      !rawLabel || rawLabel === 'Appmax Principal' ? autoOfficialLabel : rawLabel;

    if (existingRes.rows.length > 0) {
      const existingId = String(existingRes.rows[0].id);
      const prevLabel = String(existingRes.rows[0].account_label || '');
      const keepNiceLabel =
        !rawLabel || rawLabel === 'Appmax Principal'
          ? prevLabel && prevLabel !== 'Appmax Principal'
            ? prevLabel
            : autoOfficialLabel
          : rawLabel;

      await db.execute({
        sql: `UPDATE appmax_accounts
              SET account_label = ?,
                  merchant_id = COALESCE(?, merchant_id),
                  merchant_name = COALESCE(?, merchant_name),
                  client_id = ?,
                  client_secret = ?,
                  external_id = COALESCE(?, external_id),
                  webhook_secret = CASE WHEN ? != '' THEN ? ELSE webhook_secret END,
                  environment = ?,
                  default_country = ?,
                  default_shipping_model_id = COALESCE(?, default_shipping_model_id),
                  default_product_id = COALESCE(?, default_product_id),
                  default_variant_label = COALESCE(?, default_variant_label),
                  access_token = ?,
                  token_expires_at = ?,
                  is_active = 1
              WHERE id = ?`,
        args: [
          keepNiceLabel,
          probed.merchantId,
          probed.merchantName,
          clientId,
          clientSecret,
          externalId,
          webhookSecret,
          webhookSecret,
          environment,
          defaultCountry,
          body.defaultShippingModelId || null,
          body.defaultProductId || null,
          body.defaultVariantLabel || null,
          probed.accessToken,
          probed.expiresAtIso,
          existingId
        ]
      });

      const updated = await getAppmaxAccountById(existingId);
      return NextResponse.json({
        ok: true,
        mergedDuplicate: true,
        merchantId: probed.merchantId,
        merchantName: probed.merchantName,
        message: probed.merchantName
          ? `A loja "${probed.merchantName}" (ID #${probed.merchantId}) já estava conectada como "${keepNiceLabel}"! Atualizamos a credencial existente para evitar duplicidade.`
          : `Este Client ID já estava conectado em "${keepNiceLabel}"! Atualizamos a conexão existente sem duplicar.`,
        account: updated ? { ...updated, clientSecret: '••••••••', accessToken: null } : null
      });
    }

    const id = createUuid();
    await db.execute({
      sql: `INSERT INTO appmax_accounts (
        id, account_label, merchant_id, merchant_name, client_id, client_secret, external_id, webhook_secret,
        environment, access_token, token_expires_at, default_country, default_shipping_model_id, default_product_id,
        default_variant_label, default_partner_handoff, default_absent_retry,
        auto_send_email, auto_push_tracking, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      args: [
        id,
        resolvedLabel,
        probed.merchantId,
        probed.merchantName,
        clientId,
        clientSecret,
        externalId,
        webhookSecret,
        environment,
        probed.accessToken,
        probed.expiresAtIso,
        defaultCountry,
        body.defaultShippingModelId || 'sla-express-24-48',
        body.defaultProductId || null,
        body.defaultVariantLabel || null,
        body.defaultPartnerHandoff ? 1 : 0,
        body.defaultAbsentRetry ? 1 : 0,
        body.autoSendEmail !== false ? 1 : 0,
        body.autoPushTracking !== false ? 1 : 0,
        nowIso
      ]
    });

    const created = await getAppmaxAccountById(id);
    return NextResponse.json(
      {
        ok: true,
        mergedDuplicate: false,
        merchantId: probed.merchantId,
        merchantName: probed.merchantName,
        message: probed.merchantName
          ? `Loja oficial "${probed.merchantName}" (ID #${probed.merchantId}) conectada com sucesso!`
          : 'Loja Appmax conectada com sucesso!',
        account: created ? { ...created, clientSecret: '••••••••', accessToken: null } : null
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao salvar conta Appmax.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
