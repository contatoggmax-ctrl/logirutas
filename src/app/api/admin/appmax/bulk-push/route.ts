import { NextRequest, NextResponse } from 'next/server';
import { pushExistingShipmentTrackingToAppmax } from '@/lib/appmax/sync';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const shipmentIds: string[] = Array.isArray(body.shipmentIds)
      ? body.shipmentIds.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];
    const preferredAccountId = body.accountId ? String(body.accountId).trim() : undefined;

    if (shipmentIds.length === 0) {
      return NextResponse.json(
        { error: 'Selecione ao menos 1 guia para sincronizar com a Appmax.' },
        { status: 400 }
      );
    }

    let synced = 0;
    let failed = 0;
    const errors: Array<{ shipmentId: string; error: string }> = [];

    for (const id of shipmentIds) {
      try {
        const res = await pushExistingShipmentTrackingToAppmax(
          id,
          preferredAccountId && preferredAccountId !== 'ALL' ? preferredAccountId : undefined
        );
        if (res.ok) {
          synced++;
        } else {
          failed++;
          errors.push({ shipmentId: id, error: res.error || 'Falha na API Appmax' });
        }
      } catch (err) {
        failed++;
        errors.push({
          shipmentId: id,
          error: err instanceof Error ? err.message : 'Erro ao enviar para Appmax'
        });
      }
    }

    return NextResponse.json({
      ok: true,
      total: shipmentIds.length,
      synced,
      failed,
      errors
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao sincronizar lote com a Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
