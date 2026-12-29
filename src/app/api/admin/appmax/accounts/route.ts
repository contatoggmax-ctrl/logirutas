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
import { fetchAppmaxMerchantInfo } from '@/lib/appmax/client';

export async function GET() {
  const [accounts, shippingModels, products] = await Promise.all([
    listAppmaxAccounts(),
    listShippingModels(true),
    listProducts(true)
  ]);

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
    const accountLabel = String(body.accountLabel || 'Appmax Principal').trim();
    const clientId = String(body.clientId || '').trim();
    const clientSecret = String(body.clientSecret || '').trim();
    const externalId = body.externalId ? String(body.externalId).trim() : null;
    const webhookSecret = body.webhookSecret ? String(body.webhookSecret).trim() : '';
    const environment = body.environment === 'sandbox' ? 'sandbox' : 'production';
    const defaultCountry = normalizeCountryCode(body.defaultCountry, 'AR');

    if (!clientId || !clientSecret) {
      return NextResponse.json(
        { error: 'Informe o Client ID e o Secret da Appmax.' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const nowIso = new Date().toISOString();
    const existingRes = await db.execute({
      sql: 'SELECT id FROM appmax_accounts WHERE client_id = ? LIMIT 1',
      args: [clientId]
    });

    if (existingRes.rows.length > 0) {
      const existingId = String(existingRes.rows[0].id);
      await db.execute({
        sql: `UPDATE appmax_accounts
              SET account_label = ?,
                  client_secret = ?,
                  external_id = COALESCE(?, external_id),
                  webhook_secret = ?,
                  environment = ?,
                  default_country = ?,
                  default_shipping_model_id = ?,
                  default_product_id = ?,
                  default_variant_label = ?,
                  default_partner_handoff = ?,
                  default_absent_retry = ?,
                  auto_send_email = ?,
                  auto_push_tracking = ?,
                  access_token = NULL,
                  token_expires_at = NULL,
                  is_active = 1
              WHERE id = ?`,
        args: [
          accountLabel,
          clientSecret,
          externalId,
          webhookSecret,
          environment,
          defaultCountry,
          body.defaultShippingModelId || null,
          body.defaultProductId || null,
          body.defaultVariantLabel || null,
          body.defaultPartnerHandoff ? 1 : 0,
          body.defaultAbsentRetry ? 1 : 0,
          body.autoSendEmail !== false ? 1 : 0,
          body.autoPushTracking !== false ? 1 : 0,
          existingId
        ]
      });
      let updated = await getAppmaxAccountById(existingId);
      if (updated && (!body.accountLabel || accountLabel === 'Appmax Principal')) {
        const mInfo = await fetchAppmaxMerchantInfo(updated);
        if (mInfo?.name) {
          const detectedLabel = mInfo.id ? `${mInfo.name} (#${mInfo.id})` : mInfo.name;
          await db.execute({
            sql: 'UPDATE appmax_accounts SET account_label = ? WHERE id = ?',
            args: [detectedLabel, existingId]
          });
          updated = await getAppmaxAccountById(existingId);
        }
      }
      return NextResponse.json({
        ok: true,
        account: updated ? { ...updated, clientSecret: '••••••••', accessToken: null } : null
      });
    }

    const id = createUuid();
    await db.execute({
      sql: `INSERT INTO appmax_accounts (
        id, account_label, client_id, client_secret, external_id, webhook_secret,
        environment, default_country, default_shipping_model_id, default_product_id,
        default_variant_label, default_partner_handoff, default_absent_retry,
        auto_send_email, auto_push_tracking, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      args: [
        id,
        accountLabel,
        clientId,
        clientSecret,
        externalId,
        webhookSecret,
        environment,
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

    let created = await getAppmaxAccountById(id);
    if (created && (!body.accountLabel || accountLabel === 'Appmax Principal')) {
      const mInfo = await fetchAppmaxMerchantInfo(created);
      if (mInfo?.name) {
        const detectedLabel = mInfo.id ? `${mInfo.name} (#${mInfo.id})` : mInfo.name;
        await db.execute({
          sql: 'UPDATE appmax_accounts SET account_label = ? WHERE id = ?',
          args: [detectedLabel, id]
        });
        created = await getAppmaxAccountById(id);
      }
    }
    return NextResponse.json(
      {
        ok: true,
        account: created ? { ...created, clientSecret: '••••••••', accessToken: null } : null
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao salvar conta Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
