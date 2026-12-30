export const OFFICIAL_PORTAL_URL = 'https://www.logirutas.com';

/**
 * Resolves the canonical public portal URL, automatically upgrading legacy
 * vercel.app, localhost, or bare apex logirutas.com placeholders to
 * https://www.logirutas.com while preserving custom domains configured by the admin.
 */
export function resolveEffectivePortalUrl(
  configuredUrl?: string | null,
  fallbackOrigin?: string | null
): string {
  const normalize = (val?: string | null): string => {
    const clean = (val || '').trim().replace(/\/+$/, '');
    if (!clean) return '';
    const lower = clean.toLowerCase();
    if (
      lower === 'https://logirutas.com' ||
      lower === 'http://logirutas.com' ||
      lower === 'http://www.logirutas.com' ||
      lower.includes('.vercel.app') ||
      lower.includes('localhost:') ||
      lower.includes('127.0.0.1:')
    ) {
      return OFFICIAL_PORTAL_URL;
    }
    return clean;
  };

  return (
    normalize(configuredUrl) ||
    normalize(typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_APP_URL : '') ||
    normalize(fallbackOrigin) ||
    OFFICIAL_PORTAL_URL
  );
}

export function buildPublicTrackingUrl(
  trackingCode: string,
  configuredUrl?: string | null,
  fallbackOrigin?: string | null
): string {
  const base = resolveEffectivePortalUrl(configuredUrl, fallbackOrigin);
  return `${base}/track/${encodeURIComponent(trackingCode.trim())}`;
}
