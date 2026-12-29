import { NextRequest, NextResponse } from 'next/server';
import { listAppmaxAccounts } from '@/lib/db/queries';
import { fetchAppmaxOrderById } from '@/lib/appmax/client';
import {
  extractAppmaxOrderPreview,
  findMatchingShipmentForAppmaxPreview,
  importAppmaxOrderPayload
} from '@/lib/appmax/sync';
import { AppmaxAccount } from '@/lib/types';

async function findOrderAcrossAccounts(
  accounts: AppmaxAccount[],
  orderId: string
): Promise<
  | { found: true; account: AppmaxAccount; apiOrder: Record<string, unknown> }
  | { found: false; error: string }
> {
  const attempts = await Promise.allSettled(
    accounts.map(async (acc) => {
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
      const msg = attempt.reason instanceof Error ? attempt.reason.message : String(attempt.reason);
      if (!msg.toLowerCase().includes('(404)')) {
        non404Errors.push(`${accounts[i].accountLabel}: ${msg}`);
      }
    }
  }

  if (non404Errors.length > 0) {
    return { found: false, error: non404Errors.join(' | ') };
  }

  const checkedLabels = accounts.map((a) => `"${a.accountLabel}"`).join(', ');
  return {
    found: false,
    error: `Não encontrado nas lojas conectadas (${checkedLabels}). Conecte o Client ID + Secret da loja deste pedido em API → Credenciais na Appmax.`
  };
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
        { error: 'Informe ou cole ao menos 1 ID numérico de pedido da Appmax (ex: 137871562).' },
        { status: 400 }
      );
    }

    const previewOnly = body.previewOnly === true;
    const sendEmailOverride = typeof body.sendEmail === 'boolean' ? body.sendEmail : undefined;
    const pushTrackingOverride =
      typeof body.pushTracking === 'boolean' ? body.pushTracking : undefined;

    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;

    const results: Array<{
      orderId: string;
      ok: boolean;
      matchedAccountId?: string;
      matchedStoreLabel?: string;
      created?: boolean;
      linkedExisting?: boolean;
      trackingCode?: string;
      emailSent?: boolean;
      appmaxSynced?: boolean;
      error?: string;
      preview?: ReturnType<typeof extractAppmaxOrderPreview> & {
        alreadyImported: boolean;
        existingTrackingCode: string | null;
        matchReason: string | null;
        appmaxSyncStatus: string | null;
      };
    }> = [];

    for (const orderId of parsedIds.slice(0, 100)) {
      const lookup = await findOrderAcrossAccounts(activeAccounts, orderId);
      if (!lookup.found) {
        results.push({
          orderId,
          ok: false,
          error: lookup.error
        });
        continue;
      }

      const { account, apiOrder } = lookup;

      if (previewOnly) {
        const preview = extractAppmaxOrderPreview(apiOrder, account.defaultCountry);
        const match = await findMatchingShipmentForAppmaxPreview(preview);
        results.push({
          orderId,
          ok: true,
          matchedAccountId: account.id,
          matchedStoreLabel: account.accountLabel,
          preview: {
            ...preview,
            ...match
          }
        });
        continue;
      }

      try {
        const imported = await importAppmaxOrderPayload(account, apiOrder, {
          fallbackOrigin: origin,
          forceSendEmail: sendEmailOverride !== undefined ? sendEmailOverride : account.autoSendEmail,
          forcePushTracking:
            pushTrackingOverride !== undefined ? pushTrackingOverride : account.autoPushTracking
        });
        results.push({
          orderId,
          ok: true,
          matchedAccountId: account.id,
          matchedStoreLabel: account.accountLabel,
          created: imported.created,
          linkedExisting: imported.linkedExisting,
          trackingCode: imported.trackingCode,
          emailSent: imported.emailSent,
          appmaxSynced: imported.appmaxSynced,
          error: imported.appmaxError
        });
      } catch (err) {
        results.push({
          orderId,
          ok: false,
          matchedAccountId: account.id,
          matchedStoreLabel: account.accountLabel,
          error: err instanceof Error ? err.message : 'Erro ao sincronizar pedido via API Appmax.'
        });
      }
    }

    return NextResponse.json({
      ok: true,
      previewOnly,
      total: results.length,
      foundCount: results.filter((r) => r.ok).length,
      importedCount: results.filter((r) => r.ok && r.created).length,
      linkedCount: results.filter((r) => r.ok && r.linkedExisting).length,
      syncedCount: results.filter((r) => r.ok && r.appmaxSynced).length,
      results
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro na busca unificada da API Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
