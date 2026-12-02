import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getShipmentById } from '@/lib/db/queries';
import { fromCountryDatetimeLocalValue } from '@/lib/utils/dates';
import { ShipmentStatus } from '@/lib/types';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; eventId: string }> }
) {
  try {
    const { id, eventId } = await context.params;
    const shipment = await getShipmentById(id);
    if (!shipment) {
      return NextResponse.json({ error: 'Rastreio não encontrado.' }, { status: 404 });
    }

    const body = await req.json();
    const db = await getDb();

    let occurredAtIso: string | undefined;
    if (body.occurredAtLocal) {
      occurredAtIso = fromCountryDatetimeLocalValue(String(body.occurredAtLocal), shipment.countryCode);
    }

    await db.execute({
      sql: `UPDATE tracking_events
            SET status_code = COALESCE(?, status_code),
                title_es = COALESCE(?, title_es),
                description_es = COALESCE(?, description_es),
                location_label = COALESCE(?, location_label),
                occurred_at = COALESCE(?, occurred_at)
            WHERE id = ? AND shipment_id = ?`,
      args: [
        body.statusCode || null,
        body.titleEs || null,
        body.descriptionEs || null,
        body.locationLabel || null,
        occurredAtIso || null,
        eventId,
        id
      ]
    });

    // Recompute current_status
    const latestRes = await db.execute({
      sql: `SELECT status_code FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at DESC, created_at DESC LIMIT 1`,
      args: [id]
    });
    if (latestRes.rows[0]) {
      const latestStatus = String(latestRes.rows[0].status_code) as ShipmentStatus;
      await db.execute({
        sql: `UPDATE shipments SET current_status = ?, updated_at = ? WHERE id = ?`,
        args: [latestStatus, new Date().toISOString(), id]
      });
    }

    const updated = await getShipmentById(id);
    return NextResponse.json({ ok: true, shipment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao editar evento.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; eventId: string }> }
) {
  try {
    const { id, eventId } = await context.params;
    const db = await getDb();
    await db.execute({
      sql: 'DELETE FROM tracking_events WHERE id = ? AND shipment_id = ?',
      args: [eventId, id]
    });

    const latestRes = await db.execute({
      sql: `SELECT status_code FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at DESC, created_at DESC LIMIT 1`,
      args: [id]
    });
    const fallbackStatus = latestRes.rows[0] ? String(latestRes.rows[0].status_code) : 'PREPARING';

    await db.execute({
      sql: `UPDATE shipments
            SET current_status = ?,
                delivered_at = CASE WHEN ? = 'DELIVERED' THEN delivered_at ELSE NULL END,
                updated_at = ?
            WHERE id = ?`,
      args: [fallbackStatus, fallbackStatus, new Date().toISOString(), id]
    });

    const updated = await getShipmentById(id);
    return NextResponse.json({ ok: true, shipment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao remover evento.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
