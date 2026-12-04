import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import { ShopifyStore } from '@/lib/types';

export const SHOPIFY_OAUTH_SCOPES =
  'read_orders,write_orders,read_products,read_fulfillments,write_fulfillments,read_merchant_managed_fulfillment_orders,write_merchant_managed_fulfillment_orders,read_assigned_fulfillment_orders,write_assigned_fulfillment_orders,read_third_party_fulfillment_orders,write_third_party_fulfillment_orders';

declare global {
  // eslint-disable-next-line no-var
  var __shopifyTokenCache: Map<string, { token: string; expiresAtMs: number }> | undefined;
}

function getTokenCache() {
  if (!globalThis.__shopifyTokenCache) {
    globalThis.__shopifyTokenCache = new Map();
  }
  return globalThis.__shopifyTokenCache;
}

export function cleanShopDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
}

export function isValidShopifyDomain(domain: string): boolean {
  const clean = cleanShopDomain(domain);
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(clean);
}

export function isDemoToken(token: string): boolean {
  const t = token.trim();
  return !t || t.startsWith('shpat_demo') || t === 'demo';
}

export function isPendingOAuthToken(token: string): boolean {
  return token.trim() === 'PENDING_OAUTH';
}

export function parseClientCredentials(rawToken: string): {
  clientId: string;
  clientSecret: string;
} | null {
  const t = rawToken.trim();
  if (!t.startsWith('cc:')) return null;
  const rest = t.slice(3);
  const sep = rest.indexOf(':');
  if (sep <= 0) return null;
  return {
    clientId: rest.slice(0, sep).trim(),
    clientSecret: rest.slice(sep + 1).trim()
  };
}

export function resolveAppCredentials(
  store?: Partial<ShopifyStore> | null
): { clientId: string; clientSecret: string } | null {
  if (store?.clientId?.trim() && store?.clientSecret?.trim()) {
    return {
      clientId: store.clientId.trim(),
      clientSecret: store.clientSecret.trim()
    };
  }
  if (store?.accessToken) {
    const parsed = parseClientCredentials(store.accessToken);
    if (parsed?.clientId && parsed?.clientSecret) {
      return parsed;
    }
  }
  const envId = process.env.SHOPIFY_CLIENT_ID?.trim();
  const envSecret = process.env.SHOPIFY_CLIENT_SECRET?.trim();
  if (envId && envSecret) {
    return { clientId: envId, clientSecret: envSecret };
  }
  return null;
}

export async function resolveShopifyAccessToken(
  store: ShopifyStore,
  forceRefresh = false
): Promise<string> {
  const raw = store.accessToken.trim();
  if (isPendingOAuthToken(raw)) {
    throw new Error(
      'Autorização OAuth ainda não concluída. Clique em "Autorizar na Shopify" no card da loja.'
    );
  }

  const usesClientCredentials = raw === 'CLIENT_CREDENTIALS' || Boolean(parseClientCredentials(raw));
  if (!usesClientCredentials) {
    return raw;
  }

  const creds = resolveAppCredentials(store);
  if (!creds) {
    throw new Error('Client ID e Client Secret não configurados para esta loja.');
  }

  const cache = getTokenCache();
  const cacheKey = `${store.id}:${creds.clientId}`;
  const cached = cache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAtMs > Date.now() + 120_000) {
    return cached.token;
  }

  const domain = cleanShopDomain(store.shopDomain);
  const tokenRes = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      grant_type: 'client_credentials'
    }).toString()
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(
      `Falha ao autenticar Client ID/Secret na Shopify (${tokenRes.status}): ${errText.slice(0, 240) || tokenRes.statusText}`
    );
  }

  const data = (await tokenRes.json()) as { access_token: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Shopify não retornou access_token para este Client ID/Secret.');
  }

  const ttlSec = Math.max(300, Number(data.expires_in || 86400));
  cache.set(cacheKey, {
    token: data.access_token,
    expiresAtMs: Date.now() + ttlSec * 1000
  });

  return data.access_token;
}

export function verifyShopifyOAuthQueryHmac(
  searchParams: URLSearchParams,
  clientSecret: string
): boolean {
  const hmac = searchParams.get('hmac');
  if (!hmac || !clientSecret.trim()) return false;

  const entries: [string, string][] = [];
  searchParams.forEach((value, key) => {
    if (key !== 'hmac' && key !== 'signature') {
      entries.push([key, value]);
    }
  });
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const message = entries.map(([k, v]) => `${k}=${v}`).join('&');

  try {
    const generated = crypto
      .createHmac('sha256', clientSecret.trim())
      .update(message, 'utf8')
      .digest('hex');
    const a = Buffer.from(generated, 'utf8');
    const b = Buffer.from(hmac.trim().toLowerCase(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function exchangeShopifyOAuthCode(
  shopDomain: string,
  clientId: string,
  clientSecret: string,
  code: string
): Promise<{ accessToken: string; scope: string }> {
  const domain = cleanShopDomain(shopDomain);
  const res = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      client_id: clientId.trim(),
      client_secret: clientSecret.trim(),
      code: code.trim()
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Falha ao trocar código OAuth pelo shpat_ (${res.status}): ${errText.slice(0, 240) || res.statusText}`
    );
  }

  const data = (await res.json()) as { access_token?: string; scope?: string };
  if (!data.access_token) {
    throw new Error('A Shopify não retornou access_token (shpat_) no callback OAuth.');
  }

  return {
    accessToken: data.access_token,
    scope: data.scope || ''
  };
}

export function verifyShopifyWebhookHmac(
  rawBody: string,
  hmacHeader: string | null,
  webhookSecret: string,
  extraSecrets: (string | null | undefined)[] = []
): boolean {
  const candidates = Array.from(
    new Set(
      [webhookSecret, ...extraSecrets, process.env.SHOPIFY_CLIENT_SECRET]
        .map((s) => (s || '').trim())
        .filter((s) => s && s !== 'whsec_optional' && !s.startsWith('whsec_demo'))
    )
  );

  if (candidates.length === 0) {
    return true;
  }
  if (!hmacHeader) return false;

  const receivedBuf = Buffer.from(hmacHeader.trim(), 'utf8');
  for (const secret of candidates) {
    try {
      const generated = crypto
        .createHmac('sha256', secret)
        .update(rawBody, 'utf8')
        .digest('base64');
      const genBuf = Buffer.from(generated, 'utf8');
      if (genBuf.length === receivedBuf.length && crypto.timingSafeEqual(genBuf, receivedBuf)) {
        return true;
      }
    } catch {
      // Try next candidate secret
    }
  }
  return false;
}

export async function shopifyAdminFetch<T = unknown>(
  store: ShopifyStore,
  endpointPath: string,
  init?: RequestInit
): Promise<T> {
  const domain = cleanShopDomain(store.shopDomain);
  const version = store.apiVersion || '2025-01';
  const url = `https://${domain}/admin/api/${version}${endpointPath}`;

  let token = await resolveShopifyAccessToken(store, false);
  let response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': token,
      ...(init?.headers || {})
    }
  });

  if (
    response.status === 401 &&
    (store.accessToken === 'CLIENT_CREDENTIALS' || Boolean(parseClientCredentials(store.accessToken)))
  ) {
    token = await resolveShopifyAccessToken(store, true);
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': token,
        ...(init?.headers || {})
      }
    });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Shopify API (${response.status}): ${errText.slice(0, 280) || response.statusText}`);
  }

  return (await response.json()) as T;
}

export async function registerShopifyOrderWebhooks(
  store: ShopifyStore,
  publicBaseUrl: string
): Promise<{
  ok: boolean;
  webhookUrl: string;
  registered: string[];
  existing: string[];
  warning?: string;
}> {
  const cleanBase = publicBaseUrl.trim().replace(/\/$/, '');
  const webhookUrl = `${cleanBase}/api/webhooks/shopify/${store.id}`;

  if (
    !cleanBase.startsWith('https://') ||
    cleanBase.includes('localhost') ||
    cleanBase.includes('127.0.0.1')
  ) {
    return {
      ok: false,
      webhookUrl,
      registered: [],
      existing: [],
      warning:
        'A Shopify exige URL pública com HTTPS (ex.: domínio na Vercel) para registrar webhooks automaticamente.'
    };
  }

  const listData = await shopifyAdminFetch<{
    webhooks?: { id: number; topic: string; address: string }[];
  }>(store, '/webhooks.json');

  const currentHooks = listData.webhooks || [];
  const topicsToEnsure = ['orders/paid'];
  const registered: string[] = [];
  const existing: string[] = [];

  for (const topic of topicsToEnsure) {
    const alreadyExists = currentHooks.some(
      (w) => w.topic === topic && w.address.replace(/\/$/, '') === webhookUrl
    );
    if (alreadyExists) {
      existing.push(topic);
      continue;
    }

    await shopifyAdminFetch(store, '/webhooks.json', {
      method: 'POST',
      body: JSON.stringify({
        webhook: {
          topic,
          address: webhookUrl,
          format: 'json'
        }
      })
    });
    registered.push(topic);
  }

  const db = await getDb();
  await db.execute({
    sql: 'UPDATE shopify_stores SET webhooks_registered = 1 WHERE id = ?',
    args: [store.id]
  });

  return {
    ok: true,
    webhookUrl,
    registered,
    existing
  };
}

export async function testShopifyConnection(
  store: ShopifyStore
): Promise<{ ok: boolean; mode: 'LIVE' | 'DEMO'; shopName: string; message: string }> {
  if (isDemoToken(store.accessToken)) {
    return {
      ok: true,
      mode: 'DEMO',
      shopName: store.storeLabel,
      message:
        'Loja em Modo Demonstração. Para produção, clique em "Autorizar na Shopify" (OAuth) no card da loja.'
    };
  }

  const data = await shopifyAdminFetch<{ shop: { name: string; domain: string; currency: string } }>(
    store,
    '/shop.json'
  );

  return {
    ok: true,
    mode: 'LIVE',
    shopName: data.shop.name,
    message: `Conectado com sucesso à loja "${data.shop.name}" (${data.shop.domain} • Moeda: ${data.shop.currency})!`
  };
}

export async function fetchShopifyProductPrimaryImage(
  store: ShopifyStore,
  shopifyProductId: string | number
): Promise<string | null> {
  if (isDemoToken(store.accessToken) || isPendingOAuthToken(store.accessToken)) return null;
  try {
    const data = await shopifyAdminFetch<{ product?: { image?: { src?: string } } }>(
      store,
      `/products/${shopifyProductId}.json?fields=id,image`,
      { signal: AbortSignal.timeout(2500) }
    );
    return data.product?.image?.src || null;
  } catch {
    return null;
  }
}
