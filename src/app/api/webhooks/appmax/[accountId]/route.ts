import { NextRequest } from 'next/server';
import { handleAppmaxWebhookGet, handleAppmaxWebhookPost } from '@/lib/appmax/webhookHandler';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ accountId: string }> }
) {
  const { accountId } = await context.params;
  return handleAppmaxWebhookGet(accountId);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ accountId: string }> }
) {
  const { accountId } = await context.params;
  return handleAppmaxWebhookPost(req, accountId);
}
