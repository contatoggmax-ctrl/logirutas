import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import { AppmaxAccount } from '@/lib/types';

declare global {
  // eslint-disable-next-line no-var
  var __appmaxRefreshLocks: Map<string, Promise<string>> | undefined;
}

function getRefreshLockMap(): Map<string, Promise<string>> {
  if (!globalThis.__appmaxRefreshLocks) {
    globalThis.__appmaxRefreshLocks = new Map<string, Promise<string>>();
  }
  return globalThis.__appmaxRefreshLocks;
}

export function getAppmaxBaseUrls(environment: 'production' | 'sandbox' = 'production'): {
  authUrl: string;
  apiUrl: string;
} {
  if (environment === 'sandbox') {
    return {
      authUrl: 'https://auth.sandboxappmax.com.br',
      apiUrl: 'https://api.sandboxappmax.com.br'
    };
  }
  return {
    authUrl: 'https://auth.appmax.com.br',
    apiUrl: 'https://api.appmax.com.br'
  };
}

interface AppmaxOAuthResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
  message?: string;
}

export async function mintAppmaxAccessToken(account: AppmaxAccount): Promise<{
  accessToken: string;
  expiresAtIso: string;
}> {
  const { authUrl } = getAppmaxBaseUrls(account.environment);
  const res = await fetch(`${authUrl}/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: account.clientId.trim(),
      client_secret: account.clientSecret.trim()
    }).toString(),
    cache: 'no-store'
  });

  const data = (await res.json().catch(() => ({}))) as AppmaxOAuthResponse;
  if (!res.ok || !data.access_token) {
    const errMsg =
      data.error_description || data.message || data.error || res.statusText || 'Credenciais inválidas';
    throw new Error(`Appmax OAuth2 (${res.status}): ${errMsg}`);
  }

  const expiresInSec = Number(data.expires_in || 3600);
  const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();

  const db = await getDb();
  await db.execute({
    sql: 'UPDATE appmax_accounts SET access_token = ?, token_expires_at = ? WHERE id = ?',
    args: [data.access_token, expiresAtIso, account.id]
  });

  account.accessToken = data.access_token;
  account.tokenExpiresAt = expiresAtIso;

  return {
    accessToken: data.access_token,
    expiresAtIso
  };
}

export async function getValidAppmaxAccessToken(
  account: AppmaxAccount,
  forceRefresh = false
): Promise<string> {
  if (!forceRefresh && account.accessToken && account.tokenExpiresAt) {
    const expMs = Date.parse(account.tokenExpiresAt);
    // Keep 2-minute safety margin before 1h JWT expires
    if (Number.isFinite(expMs) && expMs - Date.now() > 120_000) {
      return account.accessToken;
    }
  }

  const locks = getRefreshLockMap();
  const inFlight = locks.get(account.id);
  if (inFlight) {
    return inFlight;
  }

  const promise = (async () => {
    const fresh = await mintAppmaxAccessToken(account);
    return fresh.accessToken;
  })().finally(() => {
    locks.delete(account.id);
  });

  locks.set(account.id, promise);
  return promise;
}

export async function appmaxApiFetch<T = unknown>(
  account: AppmaxAccount,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const { apiUrl } = getAppmaxBaseUrls(account.environment);
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${apiUrl}${cleanPath}`;

  let token = await getValidAppmaxAccessToken(account, false);
  const doRequest = (bearer: string) =>
    fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init.headers || {})
      },
      cache: 'no-store'
    });

  let res = await doRequest(token);

  if (res.status === 401) {
    token = await getValidAppmaxAccessToken(account, true);
    res = await doRequest(token);
  }

  // Handle Appmax 100 req/min rate limit gracefully during 80-500+ order batch processing
  const retryDelaysMs = [3000, 6000, 10000, 15000, 15000, 15000];
  for (let attempt = 0; res.status === 429 && attempt < retryDelaysMs.length; attempt++) {
    const retryAfterHeader = Number(res.headers.get('retry-after') || '0');
    const waitMs =
      Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
        ? Math.min(retryAfterHeader * 1000 + 500, 30000)
        : retryDelaysMs[attempt];
    await new Promise((r) => setTimeout(r, waitMs));
    res = await doRequest(token);
  }

  const text = await res.text().catch(() => '');
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }

  if (!res.ok) {
    const msg =
      typeof parsed === 'object' && parsed !== null
        ? String(
            (parsed as { message?: string; error?: string }).message ||
              (parsed as { error?: string }).error ||
              text.slice(0, 260) ||
              res.statusText
          )
        : res.statusText;
    throw new Error(`Appmax API (${res.status}): ${msg}`);
  }

  return parsed as T;
}

export async function probeAppmaxCredentials(
  clientId: string,
  clientSecret: string,
  environment: 'production' | 'sandbox' = 'production'
): Promise<{
  accessToken: string;
  expiresAtIso: string;
  merchantId: string | null;
  merchantName: string | null;
}> {
  const { authUrl, apiUrl } = getAppmaxBaseUrls(environment);
  const res = await fetch(`${authUrl}/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId.trim(),
      client_secret: clientSecret.trim()
    }).toString(),
    cache: 'no-store'
  });

  const data = (await res.json().catch(() => ({}))) as AppmaxOAuthResponse;
  if (!res.ok || !data.access_token) {
    const errMsg =
      data.error_description || data.message || data.error || res.statusText || 'Credenciais inválidas';
    throw new Error(`Credenciais recusadas pela Appmax (${res.status}): ${errMsg}`);
  }

  const expiresInSec = Number(data.expires_in || 3600);
  const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();

  let merchantId: string | null = null;
  let merchantName: string | null = null;
  try {
    const mRes = await fetch(`${apiUrl}/v1/merchant`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${data.access_token}`,
        Accept: 'application/json'
      },
      cache: 'no-store'
    });
    if (mRes.ok) {
      const mJson = (await mRes.json().catch(() => ({}))) as {
        data?: { merchant?: { id?: number | string; name?: string } };
        merchant?: { id?: number | string; name?: string };
      };
      const m = mJson.data?.merchant || mJson.merchant;
      if (m) {
        if (m.id !== undefined && m.id !== null) merchantId = String(m.id);
        if (m.name) merchantName = String(m.name).trim();
      }
    }
  } catch {
    // Keep token even if merchant endpoint is unavailable
  }

  return {
    accessToken: data.access_token,
    expiresAtIso,
    merchantId,
    merchantName
  };
}

export async function fetchAppmaxMerchantInfo(account: AppmaxAccount): Promise<{
  id: number | string;
  name: string;
} | null> {
  try {
    const res = await appmaxApiFetch<{
      data?: { merchant?: { id?: number | string; name?: string } };
      merchant?: { id?: number | string; name?: string };
    }>(account, '/v1/merchant', { method: 'GET' });
    const m = res.data?.merchant || res.merchant;
    if (m && (m.id || m.name)) {
      const idStr = m.id !== undefined && m.id !== null ? String(m.id) : '';
      const nameStr = String(m.name || '').trim();
      const db = await getDb();
      await db
        .execute({
          sql: 'UPDATE appmax_accounts SET merchant_id = COALESCE(?, merchant_id), merchant_name = COALESCE(?, merchant_name) WHERE id = ?',
          args: [idStr || null, nameStr || null, account.id]
        })
        .catch(() => {});
      return { id: idStr, name: nameStr };
    }
    return null;
  } catch {
    return null;
  }
}

export async function testAppmaxConnection(account: AppmaxAccount): Promise<{
  ok: boolean;
  tokenOk: boolean;
  merchantId?: string | number;
  merchantName?: string;
  apiMessage: string;
}> {
  const fresh = await mintAppmaxAccessToken(account);
  const { apiUrl } = getAppmaxBaseUrls(account.environment);

  // 1. Official OpenAPI merchant identity check: GET /v1/merchant returns the exact store id & name!
  const merchantRes = await fetch(`${apiUrl}/v1/merchant`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${fresh.accessToken}`,
      Accept: 'application/json'
    },
    cache: 'no-store'
  });

  if (merchantRes.ok) {
    const mJson = (await merchantRes.json().catch(() => ({}))) as {
      data?: { merchant?: { id?: number; name?: string } };
    };
    const m = mJson.data?.merchant;
    if (m?.name) {
      return {
        ok: true,
        tokenOk: true,
        merchantId: m.id,
        merchantName: m.name,
        apiMessage: `Conectado à loja Appmax "${m.name}" (ID #${m.id ?? '?'})! Token válido até ${new Date(
          fresh.expiresAtIso
        ).toLocaleTimeString('pt-BR')}.`
      };
    }
  }

  if (merchantRes.status === 401 || merchantRes.status === 403 || merchantRes.status === 404) {
    const errJson = (await merchantRes.json().catch(() => ({}))) as { message?: string };
    if (merchantRes.status === 401 || merchantRes.status === 403) {
      return {
        ok: false,
        tokenOk: true,
        apiMessage: `Token emitido, mas a API recusou (${merchantRes.status}: ${
          errJson.message || 'sem permissão'
        }). Use o Client ID e Secret do Merchant gerados em API → Credenciais.`
      };
    }
  }

  return {
    ok: true,
    tokenOk: true,
    apiMessage: `Conectado com sucesso à Appmax (${account.environment})! Token OAuth2 válido até ${new Date(
      fresh.expiresAtIso
    ).toLocaleTimeString('pt-BR')}.`
  };
}

export async function fetchAppmaxOrderById(
  account: AppmaxAccount,
  orderId: string | number
): Promise<Record<string, unknown>> {
  const cleanId = String(orderId).trim().replace(/^#/, '');
  const res = await appmaxApiFetch<{ data?: Record<string, unknown> } & Record<string, unknown>>(
    account,
    `/v1/orders/${encodeURIComponent(cleanId)}`,
    { method: 'GET' }
  );
  return (res.data && typeof res.data === 'object' ? res.data : res) as Record<string, unknown>;
}

export async function pushTrackingCodeToAppmax(
  account: AppmaxAccount,
  orderId: string | number,
  trackingCode: string,
  shippingCompany?: string | null
): Promise<unknown> {
  const rawOrderId = String(orderId).trim().replace(/^#/, '');
  const numericOrderId = /^\d+$/.test(rawOrderId) ? Number(rawOrderId) : rawOrderId;
  const company = (shippingCompany || 'LogiRutas').trim();

  // Official OpenAPI TrackingCodeRequest schema requires { order_id: integer, shipping_tracking_code: string }
  const payloads: Array<Record<string, unknown>> = [
    {
      order_id: numericOrderId,
      shipping_tracking_code: trackingCode
    },
    {
      order_id: numericOrderId,
      shipping_tracking_code: trackingCode,
      delivery_tracking_code: trackingCode,
      tracking_code: trackingCode,
      shipping_company: company
    }
  ];

  let lastErr: Error | null = null;
  for (const bodyObj of payloads) {
    try {
      return await appmaxApiFetch(account, '/v1/orders/shipping-tracking-code', {
        method: 'POST',
        body: JSON.stringify(bodyObj)
      });
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      const msg = lastErr.message.toLowerCase();
      if (!msg.includes('(422)') && !msg.includes('(400)')) {
        throw lastErr;
      }
    }
  }

  throw lastErr || new Error('Falha ao enviar código de rastreio para a Appmax.');
}

export async function upsertAppmaxCustomer(
  account: AppmaxAccount,
  customer: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    documentNumber?: string | null;
    ip?: string;
    address?: {
      postcode?: string | null;
      street?: string;
      number?: string;
      complement?: string | null;
      district?: string;
      city?: string;
      state?: string;
    };
  }
): Promise<unknown> {
  return appmaxApiFetch(account, '/v1/customers', {
    method: 'POST',
    body: JSON.stringify({
      first_name: customer.firstName,
      last_name: customer.lastName,
      email: customer.email,
      phone: customer.phone,
      document_number: customer.documentNumber || undefined,
      ip: customer.ip || '127.0.0.1',
      address: customer.address
    })
  });
}

export function verifyAppmaxWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  const cleanSecret = secret.trim();
  if (!cleanSecret) {
    // Allow if admin hasn't configured an optional webhook secret yet
    return true;
  }
  if (!signatureHeader) return false;
  const cleanHeader = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
  const digest = crypto.createHmac('sha256', cleanSecret).update(rawBody, 'utf8').digest('hex').toLowerCase();

  try {
    const a = Buffer.from(digest, 'utf8');
    const b = Buffer.from(cleanHeader, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
