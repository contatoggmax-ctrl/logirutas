import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getAppmaxAccountById } from '@/lib/db/queries';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await getAppmaxAccountById(id);
    if (!existing) {
      return NextResponse.json({ error: 'Conta Appmax não encontrada.' }, { status: 404 });
    }

    const body = await req.json();
    const db = await getDb();

    const nextSecret =
      body.clientSecret && String(body.clientSecret).trim() && !String(body.clientSecret).includes('••••')
        ? String(body.clientSecret).trim()
        : existing.clientSecret;
    const credentialsChanged =
      (body.clientId && String(body.clientId).trim() !== existing.clientId) ||
      nextSecret !== existing.clientSecret;

    await db.execute({
      sql: `UPDATE appmax_accounts
            SET account_label = ?,
                client_id = ?,
                client_secret = ?,
                external_id = ?,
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
                is_active = ?,
                access_token = CASE WHEN ? = 1 THEN NULL ELSE access_token END,
                token_expires_at = CASE WHEN ? = 1 THEN NULL ELSE token_expires_at END
            WHERE id = ?`,
      args: [
        body.accountLabel !== undefined ? String(body.accountLabel).trim() : existing.accountLabel,
        body.clientId !== undefined ? String(body.clientId).trim() : existing.clientId,
        nextSecret,
        body.externalId !== undefined ? (body.externalId ? String(body.externalId).trim() : null) : existing.externalId,
        body.webhookSecret !== undefined ? String(body.webhookSecret).trim() : existing.webhookSecret,
        body.environment === 'sandbox'
          ? 'sandbox'
          : body.environment === 'production'
            ? 'production'
            : existing.environment,
        body.defaultCountry || existing.defaultCountry,
        body.defaultShippingModelId !== undefined
          ? body.defaultShippingModelId || null
          : existing.defaultShippingModelId,
        body.defaultProductId !== undefined ? body.defaultProductId || null : existing.defaultProductId,
        body.defaultVariantLabel !== undefined
          ? body.defaultVariantLabel || null
          : existing.defaultVariantLabel,
        typeof body.defaultPartnerHandoff === 'boolean'
          ? body.defaultPartnerHandoff
            ? 1
            : 0
          : existing.defaultPartnerHandoff
            ? 1
            : 0,
        typeof body.defaultAbsentRetry === 'boolean'
          ? body.defaultAbsentRetry
            ? 1
            : 0
          : existing.defaultAbsentRetry
            ? 1
            : 0,
        typeof body.autoSendEmail === 'boolean'
          ? body.autoSendEmail
            ? 1
            : 0
          : existing.autoSendEmail
            ? 1
            : 0,
        typeof body.autoPushTracking === 'boolean'
          ? body.autoPushTracking
            ? 1
            : 0
          : existing.autoPushTracking
            ? 1
            : 0,
        typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.isActive ? 1 : 0,
        credentialsChanged ? 1 : 0,
        credentialsChanged ? 1 : 0,
        id
      ]
    });

    const updated = await getAppmaxAccountById(id);
    return NextResponse.json({
      ok: true,
      account: updated ? { ...updated, clientSecret: '••••••••', accessToken: null } : null
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar conta Appmax.';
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
    await db.execute({ sql: 'DELETE FROM appmax_accounts WHERE id = ?', args: [id] });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao remover conta Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
