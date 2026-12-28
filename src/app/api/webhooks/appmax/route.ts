import { NextRequest } from 'next/server';
import { handleAppmaxWebhookGet, handleAppmaxWebhookPost } from '@/lib/appmax/webhookHandler';

export async function GET() {
  return handleAppmaxWebhookGet();
}

export async function POST(req: NextRequest) {
  return handleAppmaxWebhookPost(req);
}
