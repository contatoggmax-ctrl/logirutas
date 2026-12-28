import { NextRequest, NextResponse } from 'next/server';
import { pushExistingShipmentTrackingToAppmax } from '@/lib/appmax/sync';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const result = await pushExistingShipmentTrackingToAppmax(
      id,
      body.appmaxAccountId ? String(body.appmaxAccountId) : undefined
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || 'Falha ao enviar rastreio para a Appmax.', ...result },
        { status: 400 }
      );
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao enviar rastreio para a Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
