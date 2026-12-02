import { NextRequest, NextResponse } from 'next/server';
import { getPortalSettings } from '@/lib/db/queries';
import { sendTestWorkspaceEmail } from '@/lib/email/mailer';
import { EmailWorkspaceConfig } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const settings = await getPortalSettings();

    const cfg: EmailWorkspaceConfig = {
      ...settings.emailConfig,
      ...(body.emailConfig || {})
    };
    const toEmail = String(body.toEmail || cfg.workspaceEmail || '').trim();
    if (!toEmail) {
      return NextResponse.json(
        { error: 'Informe um e-mail de destino para o teste.' },
        { status: 400 }
      );
    }

    const res = await sendTestWorkspaceEmail(
      cfg,
      toEmail,
      body.brandName || settings.brandName
    );

    return NextResponse.json({ ok: true, messageId: res.messageId });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Falha na autenticação SMTP com Google Workspace.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
