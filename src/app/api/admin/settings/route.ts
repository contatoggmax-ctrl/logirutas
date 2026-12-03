import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db';
import { getAdminSession, hashPassword } from '@/lib/auth';
import { getPortalSettings } from '@/lib/db/queries';

export async function GET() {
  const settings = await getPortalSettings();
  const session = await getAdminSession();
  return NextResponse.json({
    settings,
    admin: session ? { email: session.email, name: session.name } : null
  });
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();
    const current = await getPortalSettings();
    const nowIso = new Date().toISOString();

    const nextEmailConfig = body.emailConfig
      ? {
          ...current.emailConfig,
          ...body.emailConfig,
          triggers: {
            ...current.emailConfig.triggers,
            ...(body.emailConfig.triggers || {})
          }
        }
      : current.emailConfig;

    await db.execute({
      sql: `UPDATE portal_settings
            SET brand_name = ?,
                brand_subtitle_es = ?,
                public_base_url = ?,
                primary_color = ?,
                logo_url = ?,
                support_whatsapp = ?,
                support_email = ?,
                message_template_es = ?,
                email_config_json = ?,
                updated_at = ?
            WHERE id = 1`,
      args: [
        body.brandName ?? current.brandName,
        body.brandSubtitleEs ?? current.brandSubtitleEs,
        body.publicBaseUrl !== undefined ? String(body.publicBaseUrl).trim() : current.publicBaseUrl,
        body.primaryColor ?? current.primaryColor,
        body.logoUrl !== undefined
          ? String(body.logoUrl).trim() === '__NONE__'
            ? null
            : String(body.logoUrl).trim() || '/logo-logirutas.png'
          : current.logoUrl,
        body.supportWhatsapp !== undefined
          ? body.supportWhatsapp
            ? String(body.supportWhatsapp).trim()
            : null
          : current.supportWhatsapp,
        body.supportEmail !== undefined
          ? body.supportEmail
            ? String(body.supportEmail).trim()
            : null
          : current.supportEmail,
        body.messageTemplateEs ?? current.messageTemplateEs,
        JSON.stringify(nextEmailConfig),
        nowIso
      ]
    });

    if (body.newAdminPassword && String(body.newAdminPassword).trim().length >= 6) {
      const session = await getAdminSession();
      if (session) {
        await db.execute({
          sql: `UPDATE admins SET password_hash = ?, email = COALESCE(?, email) WHERE id = ?`,
          args: [
            hashPassword(String(body.newAdminPassword).trim()),
            body.newAdminEmail ? String(body.newAdminEmail).trim().toLowerCase() : null,
            session.sub
          ]
        });
      }
    }

    const updated = await getPortalSettings();
    revalidatePath('/', 'layout');
    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao salvar configurações.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
