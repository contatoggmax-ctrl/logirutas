import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth-edge';
import { getDb } from '@/lib/db';
import {
  getShopifyStoreByDomain,
  getShopifyStoreById,
  listShopifyStores
} from '@/lib/db/queries';
import {
  cleanShopDomain,
  isValidShopifyDomain,
  resolveAppCredentials,
  SHOPIFY_OAUTH_SCOPES,
  verifyShopifyOAuthQueryHmac
} from '@/lib/shopify/client';
import { ShopifyStore } from '@/lib/types';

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

function buildSignedOAuthState(nonce: string, storeId: string): string {
  const ts = String(Date.now());
  const secret =
    process.env.AUTH_SECRET || 'latam-tracker-default-dev-secret-change-in-production-2026';
  const payload = `${nonce}.${storeId}.${ts}`;
  const sig = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex').slice(0, 24);
  return `${payload}.${sig}`;
}

export async function GET(req: NextRequest) {
  const origin = resolveRequestOrigin(req);

  const storeId = req.nextUrl.searchParams.get('storeId')?.trim() || '';
  const shopParam = req.nextUrl.searchParams.get('shop')?.trim() || '';
  const hmacParam = req.nextUrl.searchParams.get('hmac')?.trim() || '';

  let store: ShopifyStore | null = storeId
    ? await getShopifyStoreById(storeId)
    : shopParam
      ? await getShopifyStoreByDomain(shopParam)
      : null;

  let matchedByHmacLaunch = false;

  // If Shopify launched "Install app" with ?shop=REAL-ID.myshopify.com&hmac=..., match against saved store Client Secrets
  // and auto-correct shop_domain if the user had typed e.g. mochidad.myshopify.com instead of Shopify's internal code!
  if (shopParam && hmacParam) {
    if (store) {
      const stCreds = resolveAppCredentials(store);
      if (stCreds && verifyShopifyOAuthQueryHmac(req.nextUrl.searchParams, stCreds.clientSecret)) {
        matchedByHmacLaunch = true;
      }
    }

    if (!store || !matchedByHmacLaunch) {
      const allStores = await listShopifyStores();
      for (const candidate of allStores) {
        const cCreds = resolveAppCredentials(candidate);
        if (
          cCreds &&
          verifyShopifyOAuthQueryHmac(req.nextUrl.searchParams, cCreds.clientSecret)
        ) {
          const trueDomain = cleanShopDomain(shopParam);
          if (isValidShopifyDomain(trueDomain) && candidate.shopDomain !== trueDomain) {
            const db = await getDb();
            await db
              .execute({
                sql: 'UPDATE shopify_stores SET shop_domain = ? WHERE id = ?',
                args: [trueDomain, candidate.id]
              })
              .catch(() => {});
          }
          store = (await getShopifyStoreById(candidate.id)) || candidate;
          matchedByHmacLaunch = true;
          break;
        }
      }
    }
  }

  const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(sessionToken);

  if (!session && !matchedByHmacLaunch) {
    return NextResponse.redirect(new URL('/admin/login', origin));
  }

  if (!store) {
    const back = new URL('/admin/shopify', origin);
    back.searchParams.set('oauth', 'error');
    back.searchParams.set(
      'message',
      shopParam
        ? `Cadastre primeiro a loja (com o Client ID e Client Secret do app) em /admin/shopify e depois clique em Install app.`
        : 'Loja Shopify não encontrada para iniciar o OAuth.'
    );
    return NextResponse.redirect(back);
  }

  const shop = matchedByHmacLaunch && shopParam ? cleanShopDomain(shopParam) : cleanShopDomain(store.shopDomain);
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
      'Informe o Client ID e Client Secret da Shopify no cadastro da loja.'
    );
    return NextResponse.redirect(back);
  }

  const nonce = crypto.randomBytes(12).toString('hex');
  const state = buildSignedOAuthState(nonce, store.id);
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
    maxAge: 60 * 20
  });

  return res;
}
