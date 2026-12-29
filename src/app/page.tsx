import React from 'react';
import { redirect } from 'next/navigation';
import { getPortalSettings } from '@/lib/db/queries';
import { PublicHomeClient } from '@/components/public/PublicHomeClient';

export const dynamic = 'force-dynamic';

export default async function PublicHomePage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const shopParam = typeof sp.shop === 'string' ? sp.shop.trim() : '';
  const hmacParam = typeof sp.hmac === 'string' ? sp.hmac.trim() : '';

  // Intercept Shopify Dev Dashboard "Install app" / Custom Distribution launch on application_url
  if (shopParam && hmacParam && shopParam.includes('.myshopify.com')) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (typeof v === 'string') qs.set(k, v);
    }
    redirect(`/api/shopify/install?${qs.toString()}`);
  }

  const settings = await getPortalSettings();

  return (
    <PublicHomeClient
      brandName={settings.brandName || 'LogiRutas'}
      primaryColor={settings.primaryColor || '#0f172a'}
      logoUrl={settings.logoUrl}
    />
  );
}
