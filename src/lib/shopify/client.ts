import crypto from 'node:crypto';
import { ShopifyStore } from '@/lib/types';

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

export function verifyShopifyWebhookHmac(
  rawBody: string,
  hmacHeader: string | null,
  webhookSecret: string
): boolean {
  if (!webhookSecret || webhookSecret.startsWith('whsec_demo')) {
    return true;
  }
  if (!hmacHeader) return false;
  try {
    const generated = crypto
      .createHmac('sha256', webhookSecret.trim())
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

  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': store.accessToken.trim(),
      ...(init?.headers || {})
    }
  });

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
        'Loja em Modo Demonstração (token de exemplo). Para conectar em produção, cole o Admin API Access Token (shpat_...) do seu Custom App da Shopify.'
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
