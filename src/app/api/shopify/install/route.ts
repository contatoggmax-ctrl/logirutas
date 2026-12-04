import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth-edge';
import { getShopifyStoreByDomain, getShopifyStoreById } from '@/lib/db/queries';
import {
  cleanShopDomain,
  isValidShopifyDomain,
  resolveAppCredentials,
  SHOPIFY_OAUTH_SCOPES
} from '@/lib/shopify/client';

function resolveRequestOrigin(req: NextRequest): string {
  const proto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    req.nextUrl.protocol.replace(':', '') ||
    'https';
  const host =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host')?.trim() ||
    req.nextUrl.host;
  return `${proto}://${host}`.replace(/\/$/, '');
}

export async function GET(req: NextRequest) {
  const origin = resolveRequestOrigin(req);

  // Ensure only authenticated admin can start OAuth installation
  const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(sessionToken);
  if (!session) {
    return NextResponse.redirect(new URL('/admin/login', origin));
  }

  const storeId = req.nextUrl.searchParams.get('storeId')?.trim() || '';
  const shopParam = req.nextUrl.searchParams.get('shop')?.trim() || '';

  const store = storeId
    ? await getShopifyStoreById(storeId)
    : shopParam
      ? await getShopifyStoreByDomain(shopParam)
      : null;

  if (!store) {
    const back = new URL('/admin/shopify', origin);
    back.searchParams.set('oauth', 'error');
    back.searchParams.set('message', 'Loja Shopify não encontrada para iniciar o OAuth.');
    return NextResponse.redirect(back);
  }

  const shop = cleanShopDomain(store.shopDomain);
  if (!isValidShopifyDomain(shop)) {
    const back = new URL('/admin/shopify', origin);
    back.searchParams.set('oauth', 'error');
    back.searchParams.set(
      'message',
      `Domínio inválido (${shop}). Use o formato sualoja.myshopify.com.`
    );
    return NextResponse.redirect(back);
  }

  const creds = resolveAppCredentials(store);
  if (!creds) {
    const back = new URL('/admin/shopify', origin);
    back.searchParams.set('oauth', 'error');
    back.searchParams.set(
      'message',
      'Informe o Client ID e Client Secret da Shopify (no formulário da loja ou no .env).'
    );
    return NextResponse.redirect(back);
  }

  const nonce = crypto.randomBytes(16).toString('hex');
  const state = `${nonce}.${store.id}`;
  const redirectUri = `${origin}/api/shopify/callback`;

  const authUrl = new URL(`https://${shop}/admin/oauth/authorize`);
  authUrl.searchParams.set('client_id', creds.clientId);
  authUrl.searchParams.set('scope', SHOPIFY_OAUTH_SCOPES);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('state', state);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set('shopify_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
    path: '/',
    maxAge: 60 * 15
  });

  return res;
}
