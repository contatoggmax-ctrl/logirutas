import { NextRequest, NextResponse } from 'next/server';
import { processDueScheduledEvents } from '@/lib/automation/engine';

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  const published = await processDueScheduledEvents();
  return NextResponse.json({ ok: true, publishedEvents: published, ranAt: new Date().toISOString() });
}
