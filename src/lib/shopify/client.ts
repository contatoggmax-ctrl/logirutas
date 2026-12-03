import crypto from 'node:crypto';
import { ShopifyStore } from '@/lib/types';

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

export function isDemoToken(token: string): boolean {
  const t = token.trim();
  return !t || t.startsWith('shpat_demo') || t === 'demo';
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

export async function resolveShopifyAccessToken(
  store: ShopifyStore,
  forceRefresh = false
): Promise<string> {
  const creds = parseClientCredentials(store.accessToken);
  if (!creds) {
    return store.accessToken.trim();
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

export function verifyShopifyWebhookHmac(
  rawBody: string,
  hmacHeader: string | null,
  webhookSecret: string,
  fallbackClientSecret?: string
): boolean {
  const effectiveSecret =
    webhookSecret && webhookSecret !== 'whsec_optional'
      ? webhookSecret.trim()
      : fallbackClientSecret?.trim() || '';

  if (!effectiveSecret || effectiveSecret.startsWith('whsec_demo')) {
    return true;
  }
  if (!hmacHeader) return false;
  try {
    const generated = crypto
      .createHmac('sha256', effectiveSecret)
      .update(rawBody, 'utf8')
      .digest('base64');
    const a = Buffer.from(generated, 'utf8');
    const b = Buffer.from(hmacHeader.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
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

  // If short-lived Dev Dashboard token expired/revoked early, refresh once
  if (response.status === 401 && parseClientCredentials(store.accessToken)) {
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

export async function testShopifyConnection(
  store: ShopifyStore
): Promise<{ ok: boolean; mode: 'LIVE' | 'DEMO'; shopName: string; message: string }> {
  if (isDemoToken(store.accessToken)) {
    return {
      ok: true,
      mode: 'DEMO',
      shopName: store.storeLabel,
      message:
        'Loja em Modo Demonstração (token de exemplo). Para conectar em produção, cole o Client ID + Client Secret do Dev Dashboard da Shopify (ou shpat_...).'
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
  if (isDemoToken(store.accessToken)) return null;
  try {
    const data = await shopifyAdminFetch<{ product?: { image?: { src?: string } } }>(
      store,
      `/products/${shopifyProductId}.json?fields=id,image`
    );
    return data.product?.image?.src || null;
  } catch {
    return null;
  }
}
