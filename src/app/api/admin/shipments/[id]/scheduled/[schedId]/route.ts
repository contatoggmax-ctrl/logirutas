import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getShipmentById } from '@/lib/db/queries';
import { triggerScheduledEventNow } from '@/lib/automation/engine';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string; schedId: string }> }
) {
  try {
    const { id, schedId } = await context.params;
    await triggerScheduledEventNow(schedId);
    const updated = await getShipmentById(id);
    return NextResponse.json({ ok: true, shipment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao executar etapa agendada.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; schedId: string }> }
) {
  try {
    const { id, schedId } = await context.params;
    const db = await getDb();
    await db.execute({
      sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE id = ? AND shipment_id = ?`,
      args: [schedId, id]
    });
    const updated = await getShipmentById(id);
    return NextResponse.json({ ok: true, shipment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao cancelar etapa agendada.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
