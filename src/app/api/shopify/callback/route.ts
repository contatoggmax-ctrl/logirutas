import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getPortalSettings, getShopifyStoreByDomain, getShopifyStoreById } from '@/lib/db/queries';
import {
  cleanShopDomain,
  exchangeShopifyOAuthCode,
  isValidShopifyDomain,
  registerShopifyOrderWebhooks,
  resolveAppCredentials,
  verifyShopifyOAuthQueryHmac
} from '@/lib/shopify/client';
import { syncRecentOrdersFromShopify } from '@/lib/shopify/sync';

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

function verifySignedOAuthState(state: string): { valid: boolean; storeId: string } {
  const parts = state.split('.');
  if (parts.length === 4) {
    const [nonce, storeId, tsStr, sig] = parts;
    const ts = Number(tsStr);
    if (!nonce || !storeId || !Number.isFinite(ts) || Date.now() - ts > 25 * 60 * 1000) {
      return { valid: false, storeId: '' };
    }
    const secret =
      process.env.AUTH_SECRET || 'latam-tracker-default-dev-secret-change-in-production-2026';
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${nonce}.${storeId}.${tsStr}`, 'utf8')
      .digest('hex')
      .slice(0, 24);
    return { valid: sig === expected, storeId };
  }
  const dotIdx = state.indexOf('.');
  return { valid: false, storeId: dotIdx > 0 ? state.slice(dotIdx + 1) : '' };
}

function redirectToAdminShopify(origin: string, params: Record<string, string>): NextResponse {
  const target = new URL('/admin/shopify', origin);
  for (const [k, v] of Object.entries(params)) {
    target.searchParams.set(k, v);
  }
  const res = NextResponse.redirect(target);
  res.cookies.delete('shopify_oauth_state');
  return res;
}

export async function GET(req: NextRequest) {
  const origin = resolveRequestOrigin(req);

  try {
    const code = req.nextUrl.searchParams.get('code')?.trim() || '';
    const shopRaw = req.nextUrl.searchParams.get('shop')?.trim() || '';
    const state = req.nextUrl.searchParams.get('state')?.trim() || '';
    const cookieState = req.cookies.get('shopify_oauth_state')?.value?.trim() || '';

    if (!code || !shopRaw || !state) {
      return redirectToAdminShopify(origin, {
        oauth: 'error',
        message: 'Parâmetros de retorno OAuth incompletos (code/shop/state ausentes).'
      });
    }

    const signedCheck = verifySignedOAuthState(state);
    const cookieMatches = Boolean(cookieState && cookieState === state);

    if (!cookieMatches && !signedCheck.valid) {
      return redirectToAdminShopify(origin, {
        oauth: 'error',
        message: 'Sessão OAuth expirada. Clique em Autorizar na Shopify novamente.'
      });
    }

    const shop = cleanShopDomain(shopRaw);
    if (!isValidShopifyDomain(shop)) {
      return redirectToAdminShopify(origin, {
        oauth: 'error',
        message: `Domínio de retorno inválido: ${shop}`
      });
    }

    const store = signedCheck.storeId
      ? await getShopifyStoreById(signedCheck.storeId)
      : await getShopifyStoreByDomain(shop);

    if (!store) {
      return redirectToAdminShopify(origin, {
        oauth: 'error',
        message: 'Loja correspondente não localizada no banco de dados.'
      });
    }

    const creds = resolveAppCredentials(store);
    if (!creds) {
      return redirectToAdminShopify(origin, {
        oauth: 'error',
        message: 'Client ID / Client Secret não encontrados para concluir o OAuth.'
      });
    }

    const validHmac = verifyShopifyOAuthQueryHmac(req.nextUrl.searchParams, creds.clientSecret);
    if (!validHmac) {
      return redirectToAdminShopify(origin, {
        oauth: 'error',
        message: 'Assinatura HMAC inválida. Confira se o Client Secret salvo na loja está correto.'
      });
    }

    const { accessToken, refreshToken, tokenExpiresAt } = await exchangeShopifyOAuthCode(
      shop,
      creds.clientId,
      creds.clientSecret,
      code
    );

    const db = await getDb();
    const effectiveWebhookSecret =
      store.webhookSecret &&
      store.webhookSecret !== 'whsec_optional' &&
      !store.webhookSecret.startsWith('whsec_demo')
        ? store.webhookSecret
        : creds.clientSecret;

    await db.execute({
      sql: `UPDATE shopify_stores
            SET shop_domain = ?,
                access_token = ?,
                refresh_token = ?,
                token_expires_at = ?,
                client_id = COALESCE(?, client_id),
                client_secret = COALESCE(?, client_secret),
                webhook_secret = ?,
                is_active = 1
            WHERE id = ?`,
      args: [
        shop,
        accessToken,
        refreshToken,
        tokenExpiresAt,
        store.clientId || creds.clientId,
        store.clientSecret || creds.clientSecret,
        effectiveWebhookSecret,
        store.id
      ]
    });

    const updatedStore = await getShopifyStoreById(store.id);
    let webhookStatus = 'manual';

    if (updatedStore) {
      try {
        const settings = await getPortalSettings().catch(() => null);
        const webhookBase =
          origin.startsWith('https://') && !origin.includes('localhost')
            ? origin
            : settings?.publicBaseUrl || origin;
        const whRes = await registerShopifyOrderWebhooks(updatedStore, webhookBase);
        if (whRes.ok) {
          webhookStatus = 'auto';
        }
      } catch {
        webhookStatus = 'manual';
      }
      await syncRecentOrdersFromShopify(updatedStore.id).catch(() => null);
    }

    return redirectToAdminShopify(origin, {
      oauth: 'success',
      store: store.storeLabel,
      webhook: webhookStatus
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro inesperado no callback OAuth.';
    return redirectToAdminShopify(origin, {
      oauth: 'error',
      message
    });
  }
}
