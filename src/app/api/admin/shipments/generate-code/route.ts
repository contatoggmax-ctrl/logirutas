import { NextRequest, NextResponse } from 'next/server';
import { normalizeCountryCode } from '@/lib/constants/countries';
import { generateUniqueTrackingCode } from '@/lib/db/queries';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const country = normalizeCountryCode(searchParams.get('country'), 'MX');
  const code = await generateUniqueTrackingCode(country);
  return NextResponse.json({ code, country });
}
