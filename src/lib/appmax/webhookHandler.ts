import { NextRequest, NextResponse } from 'next/server';
import {
  getAppmaxAccountByExternalId,
  getAppmaxAccountById,
  listAppmaxAccounts
} from '@/lib/db/queries';
import { AppmaxAccount } from '@/lib/types';
import { fetchAppmaxOrderById, verifyAppmaxWebhookSignature } from './client';
import { importAppmaxOrderPayload } from './sync';

function isPaidAppmaxEvent(eventRaw: string, dataObj: Record<string, unknown>): boolean {
  const ev = eventRaw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (
    ev === 'orderpaid' ||
    ev === 'orderpaidbypix' ||
    ev === 'orderpaidwithdelay' ||
    ev === 'orderapproved' ||
    ev === 'orderupsold' ||
    ev === 'orderintegrated' ||
    ev === 'orderauthorized'
  ) {
    return true;
  }
  const status = String(dataObj.status || '').trim().toLowerCase();
  if (!ev && (status === 'aprovado' || status === 'paid' || status === 'integrado')) {
    return true;
  }
  return false;
}

export async function handleAppmaxWebhookGet(accountId?: string) {
  let account: AppmaxAccount | null = null;
  if (accountId) {
    account = await getAppmaxAccountById(accountId);
  } else {
    const all = await listAppmaxAccounts();
    account = all.find((a) => a.isActive) || null;
  }
  return NextResponse.json({
    ok: true,
    service: 'LogiRutas Appmax Webhook',
    external_id: account?.externalId || account?.id || 'logirutas-appmax'
  });
}

export async function handleAppmaxWebhookPost(req: NextRequest, accountId?: string) {
  try {
    const rawBody = await req.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    let account: AppmaxAccount | null = null;
    if (accountId) {
      account = await getAppmaxAccountById(accountId);
    } else {
      const extKey = String(
        payload.external_key || payload.external_id || payload.client_key || ''
      ).trim();
      if (extKey) {
        account = await getAppmaxAccountByExternalId(extKey);
      }
      if (!account) {
        const all = await listAppmaxAccounts();
        account = all.find((a) => a.isActive) || null;
      }
    }

    if (!account || !account.isActive) {
      return NextResponse.json(
        { error: 'Appmax account not found or inactive' },
        { status: 404 }
      );
    }

    const signature = req.headers.get('signature') || req.headers.get('x-appmax-signature');
    if (!verifyAppmaxWebhookSignature(rawBody, signature, account.webhookSecret)) {
      return NextResponse.json({ error: 'Invalid Appmax HMAC signature' }, { status: 401 });
    }

    const eventName = String(payload.event || '');
    if (eventName.toLowerCase() === 'healthcheck' || payload.ping === true) {
      return NextResponse.json({
        ok: true,
        external_id: account.externalId || account.id
      });
    }

    const dataObj =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : payload;

    if (!isPaidAppmaxEvent(eventName, dataObj)) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        event: eventName || 'unknown',
        status: dataObj.status || null
      });
    }

    // Hydrate / verify full order details from Appmax GET /v1/orders/{order_id} when available
    const orderId = String(dataObj.id || dataObj.order_id || '').trim();
    let mergedData: Record<string, unknown> = { ...dataObj };
    if (orderId && account.clientId && account.clientSecret) {
      const apiOrder = await fetchAppmaxOrderById(account, orderId).catch(() => null);
      if (apiOrder) {
        mergedData = {
          ...apiOrder,
          ...mergedData,
          customer:
            mergedData.customer && typeof mergedData.customer === 'object'
              ? {
                  ...(apiOrder.customer && typeof apiOrder.customer === 'object'
                    ? (apiOrder.customer as Record<string, unknown>)
                    : {}),
                  ...(mergedData.customer as Record<string, unknown>)
                }
              : apiOrder.customer,
          address: mergedData.address || mergedData.customer_address || apiOrder.address || apiOrder.customer_address,
          products:
            Array.isArray(mergedData.products) && mergedData.products.length > 0
              ? mergedData.products
              : apiOrder.products
        };
      }
    }

    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
    const host =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
    const origin = host ? `${proto}://${host}` : new URL(req.url).origin;

    const result = await importAppmaxOrderPayload(account, mergedData, {
      fallbackOrigin: origin
    });

    return NextResponse.json({
      ok: true,
      ...result
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Appmax webhook processing failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
