import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getAppmaxAccountById } from '@/lib/db/queries';
import { fetchAppmaxOrderById } from '@/lib/appmax/client';
import { extractAppmaxOrderPreview, importAppmaxOrderPayload } from '@/lib/appmax/sync';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const account = await getAppmaxAccountById(id);
    if (!account) {
      return NextResponse.json({ error: 'Conta Appmax não encontrada.' }, { status: 404 });
    }

    const body = await req.json();
    const rawIds: string = String(body.orderIds || '');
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
        { error: 'Informe ao menos 1 ID numérico de pedido da Appmax (ex: 137604157).' },
        { status: 400 }
      );
    }

    const previewOnly = body.previewOnly === true;
    const sendEmail = typeof body.sendEmail === 'boolean' ? body.sendEmail : account.autoSendEmail;
    const pushTracking =
      typeof body.pushTracking === 'boolean' ? body.pushTracking : account.autoPushTracking;

    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;

    const db = previewOnly ? await getDb() : null;

    const results: Array<{
      orderId: string;
      ok: boolean;
      created?: boolean;
      trackingCode?: string;
      emailSent?: boolean;
      appmaxSynced?: boolean;
      error?: string;
      preview?: ReturnType<typeof extractAppmaxOrderPreview> & {
        alreadyImported: boolean;
        existingTrackingCode: string | null;
      };
    }> = [];

    for (const orderId of parsedIds.slice(0, 50)) {
      try {
        const apiOrder = await fetchAppmaxOrderById(account, orderId);

        if (previewOnly) {
          const preview = extractAppmaxOrderPreview(apiOrder, account.defaultCountry);
          const existing = await db!.execute({
            sql: 'SELECT tracking_code FROM shipments WHERE gateway_order_id = ? LIMIT 1',
            args: [orderId]
          });
          results.push({
            orderId,
            ok: true,
            preview: {
              ...preview,
              alreadyImported: existing.rows.length > 0,
              existingTrackingCode: existing.rows[0]?.tracking_code
                ? String(existing.rows[0].tracking_code)
                : null
            }
          });
          continue;
        }

        const imported = await importAppmaxOrderPayload(account, apiOrder, {
          fallbackOrigin: origin,
          forceSendEmail: sendEmail,
          forcePushTracking: pushTracking
        });
        results.push({
          orderId,
          ok: true,
          created: imported.created,
          trackingCode: imported.trackingCode,
          emailSent: imported.emailSent,
          appmaxSynced: imported.appmaxSynced,
          error: imported.appmaxError
        });
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Erro ao consultar pedido na Appmax';
        const friendlyError = rawMsg.toLowerCase().includes('(404)')
          ? `${rawMsg} — Este ID não pertence à loja "${account.accountLabel}" na Appmax (cada loja tem seu próprio Client ID/Secret).`
          : rawMsg;
        results.push({
          orderId,
          ok: false,
          error: friendlyError
        });
      }
    }

    return NextResponse.json({
      ok: true,
      previewOnly,
      total: results.length,
      imported: results.filter((r) => r.ok && r.created).length,
      results
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao importar pedidos Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
