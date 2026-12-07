import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import { ShopifyStore } from '@/lib/types';

export const SHOPIFY_OAUTH_SCOPES =
  'read_orders,write_orders,read_products,read_locations,read_fulfillments,write_fulfillments,read_merchant_managed_fulfillment_orders,write_merchant_managed_fulfillment_orders,read_assigned_fulfillment_orders,write_assigned_fulfillment_orders,read_third_party_fulfillment_orders,write_third_party_fulfillment_orders';

declare global {
  // eslint-disable-next-line no-var
  var __shopifyTokenCache: Map<string, { token: string; expiresAtMs: number }> | undefined;
  // eslint-disable-next-line no-var
  var __shopifyRefreshLocks: Map<string, Promise<string>> | undefined;
}

function getTokenCache() {
  if (!globalThis.__shopifyTokenCache) {
    globalThis.__shopifyTokenCache = new Map();
  }
  return globalThis.__shopifyTokenCache;
}

function getRefreshLocks() {
  if (!globalThis.__shopifyRefreshLocks) {
    globalThis.__shopifyRefreshLocks = new Map();
  }
  return globalThis.__shopifyRefreshLocks;
}

export function cleanShopDomain(domain: string): string {
  const raw = domain.trim().toLowerCase();
  const adminMatch = raw.match(/admin\.shopify\.com\/store\/([a-z0-9-]+)/);
  if (adminMatch?.[1]) {
    return `${adminMatch[1]}.myshopify.com`;
  }
  const clean = raw.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (clean && !clean.includes('.')) {
    return `${clean}.myshopify.com`;
  }
  return clean;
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

export function isAuthorizedOAuthToken(token: string): boolean {
  const t = token.trim();
  if (!t || isDemoToken(t) || isPendingOAuthToken(t)) return false;
  if (t === 'CLIENT_CREDENTIALS' || t.startsWith('cc:')) return false;
  return true;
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

interface ShopifyOAuthTokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
}

async function mintClientCredentialsToken(
  domain: string,
  clientId: string,
  clientSecret: string
): Promise<{ accessToken: string; expiresAtIso: string; expiresAtMs: number }> {
  const tokenRes = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials'
    }).toString()
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(
      `Falha ao obter token expirável na Shopify (${tokenRes.status}): ${errText.slice(0, 240) || tokenRes.statusText}`
    );
  }

  const data = (await tokenRes.json()) as ShopifyOAuthTokenResponse;
  if (!data.access_token) {
    throw new Error('Shopify não retornou access_token.');
  }

  const ttlSec = Math.max(300, Number(data.expires_in || 86399));
  const expiresAtMs = Date.now() + ttlSec * 1000;
  return {
    accessToken: data.access_token,
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    expiresAtMs
  };
}

async function refreshExpiringOfflineToken(
  domain: string,
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string; expiresAtIso: string; expiresAtMs: number }> {
  const res = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken
    }).toString()
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Falha ao renovar refresh_token na Shopify (${res.status}): ${errText.slice(0, 220) || res.statusText}`
    );
  }

  const data = (await res.json()) as ShopifyOAuthTokenResponse;
  if (!data.access_token) {
    throw new Error('A Shopify não retornou novo access_token na renovação.');
  }

  const ttlSec = Math.max(300, Number(data.expires_in || 3600));
  const expiresAtMs = Date.now() + ttlSec * 1000;
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    expiresAtMs
  };
}

async function migrateLegacyOfflineTokenToExpiring(
  domain: string,
  clientId: string,
  clientSecret: string,
  legacyToken: string
): Promise<{ accessToken: string; refreshToken: string | null; expiresAtIso: string; expiresAtMs: number } | null> {
  try {
    const res = await fetch(`https://${domain}/admin/oauth/access_token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json'
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
        subject_token: legacyToken,
        subject_token_type: 'urn:shopify:params:oauth:token-type:offline-access-token',
        requested_token_type: 'urn:shopify:params:oauth:token-type:offline-access-token',
        expiring: '1'
      }).toString()
    });

    if (!res.ok) return null;
    const data = (await res.json()) as ShopifyOAuthTokenResponse;
    if (!data.access_token) return null;

    const ttlSec = Math.max(300, Number(data.expires_in || 3600));
    const expiresAtMs = Date.now() + ttlSec * 1000;
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      expiresAtIso: new Date(expiresAtMs).toISOString(),
      expiresAtMs
    };
  } catch {
    return null;
  }
}

async function resolveShopifyAccessTokenUnlocked(
  store: ShopifyStore,
  forceRefresh = false
): Promise<string> {
  const db = await getDb();

  // Always read latest persisted token fields so rotated refresh_tokens are never stale across calls
  let rawToken = store.accessToken.trim();
  let refreshToken = store.refreshToken || null;
  let tokenExpiresAt = store.tokenExpiresAt || null;
  let dbClientId = store.clientId || null;
  let dbClientSecret = store.clientSecret || null;

  if (store.id && store.id !== 'simulated-store') {
    const rowRes = await db.execute({
      sql: 'SELECT access_token, refresh_token, token_expires_at, client_id, client_secret FROM shopify_stores WHERE id = ? LIMIT 1',
      args: [store.id]
    });
    if (rowRes.rows.length > 0) {
      const r = rowRes.rows[0];
      rawToken = String(r.access_token || rawToken).trim();
      refreshToken = r.refresh_token ? String(r.refresh_token) : null;
      tokenExpiresAt = r.token_expires_at ? String(r.token_expires_at) : null;
      dbClientId = r.client_id ? String(r.client_id) : dbClientId;
      dbClientSecret = r.client_secret ? String(r.client_secret) : dbClientSecret;
    }
  }

  if (isPendingOAuthToken(rawToken)) {
    throw new Error(
      'Autorização OAuth ainda não concluída. Clique em "Autorizar na Shopify" em /admin/shopify.'
    );
  }
  if (isDemoToken(rawToken)) {
    return rawToken;
  }

  const creds = resolveAppCredentials({
    ...store,
    accessToken: rawToken,
    clientId: dbClientId,
    clientSecret: dbClientSecret
  });
  const domain = cleanShopDomain(store.shopDomain);
  const cache = getTokenCache();
  const cacheKey = `${store.id}:${creds?.clientId || 'static'}`;

  // 1. Modern Expiring Offline Token with refresh_token (Dec 2026+ standard)
  if (refreshToken && creds) {
    const expMs = tokenExpiresAt ? new Date(tokenExpiresAt).getTime() : 0;
    if (!forceRefresh && expMs > Date.now() + 120_000) {
      return rawToken;
    }

    try {
      const refreshed = await refreshExpiringOfflineToken(
        domain,
        creds.clientId,
        creds.clientSecret,
        refreshToken
      );
      await db.execute({
        sql: `UPDATE shopify_stores
              SET access_token = ?, refresh_token = ?, token_expires_at = ?
              WHERE id = ?`,
        args: [refreshed.accessToken, refreshed.refreshToken, refreshed.expiresAtIso, store.id]
      });
      cache.set(cacheKey, { token: refreshed.accessToken, expiresAtMs: refreshed.expiresAtMs });
      return refreshed.accessToken;
    } catch (refreshErr) {
      // Fallback to client_credentials if store is in same Dev Dashboard org
      const cc = await mintClientCredentialsToken(domain, creds.clientId, creds.clientSecret).catch(
        () => null
      );
      if (cc) {
        await db.execute({
          sql: `UPDATE shopify_stores
                SET access_token = ?, refresh_token = NULL, token_expires_at = ?
                WHERE id = ?`,
          args: [cc.accessToken, cc.expiresAtIso, store.id]
        });
        cache.set(cacheKey, { token: cc.accessToken, expiresAtMs: cc.expiresAtMs });
        return cc.accessToken;
      }
      throw refreshErr;
    }
  }

  // 2. Client Credentials mode OR already-minted 24h expiring token without refresh_token
  const isExplicitCC = rawToken === 'CLIENT_CREDENTIALS' || Boolean(parseClientCredentials(rawToken));
  if (isExplicitCC || (tokenExpiresAt && !refreshToken && creds)) {
    if (!creds) {
      throw new Error('Client ID e Client Secret não configurados para esta loja.');
    }
    const expMs = tokenExpiresAt ? new Date(tokenExpiresAt).getTime() : 0;
    if (!forceRefresh && !isExplicitCC && expMs > Date.now() + 120_000) {
      return rawToken;
    }
    const memCached = cache.get(cacheKey);
    if (!forceRefresh && memCached && memCached.expiresAtMs > Date.now() + 120_000) {
      return memCached.token;
    }

    const cc = await mintClientCredentialsToken(domain, creds.clientId, creds.clientSecret);
    if (!isExplicitCC && store.id && store.id !== 'simulated-store') {
      await db.execute({
        sql: `UPDATE shopify_stores SET access_token = ?, token_expires_at = ? WHERE id = ?`,
        args: [cc.accessToken, cc.expiresAtIso, store.id]
      });
    }
    cache.set(cacheKey, { token: cc.accessToken, expiresAtMs: cc.expiresAtMs });
    return cc.accessToken;
  }

  // 3. Legacy non-expiring shpat_... token: migrate automatically to Expiring Token (Dec 2026 Shopify requirement)
  if (creds && (forceRefresh || rawToken.startsWith('shpat_'))) {
    // 3a. Try official Shopify one-time token-exchange migration (expiring=1)
    const migrated = await migrateLegacyOfflineTokenToExpiring(
      domain,
      creds.clientId,
      creds.clientSecret,
      rawToken
    );
    if (migrated) {
      await db.execute({
        sql: `UPDATE shopify_stores
              SET access_token = ?, refresh_token = ?, token_expires_at = ?
              WHERE id = ?`,
        args: [migrated.accessToken, migrated.refreshToken, migrated.expiresAtIso, store.id]
      });
      cache.set(cacheKey, { token: migrated.accessToken, expiresAtMs: migrated.expiresAtMs });
      return migrated.accessToken;
    }

    // 3b. Try minting a 24h expiring token via client_credentials (works immediately for stores in same Dev Dashboard org)
    const cc = await mintClientCredentialsToken(domain, creds.clientId, creds.clientSecret).catch(
      () => null
    );
    if (cc) {
      await db.execute({
        sql: `UPDATE shopify_stores
              SET access_token = ?, refresh_token = NULL, token_expires_at = ?
              WHERE id = ?`,
        args: [cc.accessToken, cc.expiresAtIso, store.id]
      });
      cache.set(cacheKey, { token: cc.accessToken, expiresAtMs: cc.expiresAtMs });
      return cc.accessToken;
    }

    if (forceRefresh) {
      throw new Error(
        'A Shopify exige tokens expiráveis (dez/2026). Vá em Integrações Shopify (/admin/shopify) e clique em "Reautorizar OAuth" para gerar o novo token expirável.'
      );
    }
  }

  return rawToken;
}

export async function resolveShopifyAccessToken(
  store: ShopifyStore,
  forceRefresh = false
): Promise<string> {
  const locks = getRefreshLocks();
  const lockKey = store.id || store.shopDomain;
  const inflight = locks.get(lockKey);
  if (inflight && !forceRefresh) {
    return inflight;
  }

  const promise = (async () => {
    if (inflight) {
      await inflight.catch(() => {});
    }
    return resolveShopifyAccessTokenUnlocked(store, forceRefresh);
  })();

  locks.set(lockKey, promise);
  try {
    return await promise;
  } finally {
    if (locks.get(lockKey) === promise) {
      locks.delete(lockKey);
    }
  }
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
): Promise<{
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: string | null;
  scope: string;
}> {
  const domain = cleanShopDomain(shopDomain);
  // Request expiring=1 offline access token + refresh_token (mandatory for Dec 2026+ Shopify apps)
  const res = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: new URLSearchParams({
      client_id: clientId.trim(),
      client_secret: clientSecret.trim(),
      code: code.trim(),
      expiring: '1'
    }).toString()
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Falha ao obter token OAuth expirável na Shopify (${res.status}): ${errText.slice(0, 240) || res.statusText}`
    );
  }

  const data = (await res.json()) as ShopifyOAuthTokenResponse;
  if (!data.access_token) {
    throw new Error('A Shopify não retornou access_token no callback OAuth.');
  }

  const ttlSec = data.expires_in ? Math.max(300, Number(data.expires_in)) : null;
  const tokenExpiresAt = ttlSec ? new Date(Date.now() + ttlSec * 1000).toISOString() : null;

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    tokenExpiresAt,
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

  if (!response.ok && (response.status === 401 || response.status === 403)) {
    const errBody = await response.text().catch(() => '');
    const isTokenExpiryOrNonExpiringError =
      response.status === 401 ||
      errBody.includes('Non-expiring access tokens') ||
      errBody.includes('expired') ||
      errBody.includes('Invalid API key or access token');

    if (isTokenExpiryOrNonExpiringError && resolveAppCredentials(store)) {
      token = await resolveShopifyAccessToken(store, true);
      response = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': token,
          ...(init?.headers || {})
        }
      });
    } else {
      throw new Error(
        `Shopify API (${response.status}): ${errBody.slice(0, 280) || response.statusText}`
      );
    }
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

export async function fetchShopifyGrantedScopes(store: ShopifyStore): Promise<string[]> {
  if (isDemoToken(store.accessToken) || isPendingOAuthToken(store.accessToken)) return [];
  try {
    const domain = cleanShopDomain(store.shopDomain);
    const token = await resolveShopifyAccessToken(store, false);
    const res = await fetch(`https://${domain}/admin/oauth/access_scopes.json`, {
      headers: {
        Accept: 'application/json',
        'X-Shopify-Access-Token': token
      }
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { access_scopes?: Array<{ handle?: string }> };
    return (data.access_scopes || [])
      .map((s) => (s.handle || '').trim())
      .filter(Boolean);
  } catch {
    return [];
  }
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

  const [data, grantedScopes] = await Promise.all([
    shopifyAdminFetch<{ shop: { name: string; domain: string; currency: string } }>(
      store,
      '/shop.json'
    ),
    fetchShopifyGrantedScopes(store)
  ]);

  const hasFulfillmentWrite =
    grantedScopes.length === 0 ||
    grantedScopes.includes('write_merchant_managed_fulfillment_orders') ||
    grantedScopes.includes('write_third_party_fulfillment_orders') ||
    grantedScopes.includes('write_assigned_fulfillment_orders');

  const scopeNotice = !hasFulfillmentWrite
    ? ' ⚠️ ATENÇÃO: faltam escopos de Fulfillment (write_merchant_managed_fulfillment_orders) no Dev Dashboard deste app — adicione-os, clique em Release e em Reautorizar OAuth para marcar pedidos como Processados!'
    : '';

  return {
    ok: true,
    mode: 'LIVE',
    shopName: data.shop.name,
    message: `Conectado à loja "${data.shop.name}" (${data.shop.domain} • ${data.shop.currency})!${scopeNotice}`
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
