import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { createUuid, getShipmentById } from '@/lib/db/queries';
import {
  cancelSupersededScheduledEvents,
  recomputeShipmentEstimatedDates
} from '@/lib/automation/engine';
import { fromCountryDatetimeLocalValue } from '@/lib/utils/dates';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';
import { approveAndPushFulfillmentToShopify } from '@/lib/shopify/sync';
import { ShipmentStatus } from '@/lib/types';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const shipment = await getShipmentById(id);
    if (!shipment) {
      return NextResponse.json({ error: 'Rastreio não encontrado.' }, { status: 404 });
    }

    const body = await req.json();
    const statusCode = String(body.statusCode || 'IN_TRANSIT') as ShipmentStatus;
    const titleEs = String(body.titleEs || '').trim();
    const descriptionEs = String(body.descriptionEs || '').trim();
    const locationLabel = String(body.locationLabel || '').trim();

    if (!titleEs || !descriptionEs || !locationLabel) {
      return NextResponse.json(
        { error: 'Título, descrição em espanhol e localização são obrigatórios.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    let occurredAtIso = nowIso;

    if (body.occurredAtLocal) {
      occurredAtIso = fromCountryDatetimeLocalValue(String(body.occurredAtLocal), shipment.countryCode);
    } else if (body.occurredAtIso) {
      occurredAtIso = new Date(String(body.occurredAtIso)).toISOString();
    }

    const db = await getDb();
    await db.execute({
      sql: `INSERT INTO tracking_events (
        id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?)`,
      args: [
        createUuid(),
        shipment.id,
        statusCode,
        titleEs,
        descriptionEs,
        locationLabel,
        occurredAtIso,
        nowIso
      ]
    });

    // Recompute current_status from the most recent chronological event
    const latestRes = await db.execute({
      sql: `SELECT status_code, occurred_at FROM tracking_events WHERE shipment_id = ? ORDER BY occurred_at DESC, created_at DESC LIMIT 1`,
      args: [shipment.id]
    });
    const latestStatus = (latestRes.rows[0] ? String(latestRes.rows[0].status_code) : statusCode) as ShipmentStatus;

    const incAttempt = statusCode === 'OUT_FOR_DELIVERY' ? 1 : 0;
    const enablePartner = statusCode === 'PARTNER_CARRIER_TRANSFER' ? 1 : shipment.partnerHandoffEnabled ? 1 : 0;
    const enableRetry = statusCode === 'DELIVERY_ATTEMPT_FAILED' ? 1 : shipment.absentRetryEnabled ? 1 : 0;

    await db.execute({
      sql: `UPDATE shipments
            SET current_status = ?,
                attempt_count = attempt_count + ?,
                partner_handoff_enabled = ?,
                absent_retry_enabled = ?,
                delivered_at = CASE WHEN ? = 'DELIVERED' THEN ? ELSE delivered_at END,
                updated_at = ?
            WHERE id = ?`,
      args: [latestStatus, incAttempt, enablePartner, enableRetry, latestStatus, occurredAtIso, nowIso, shipment.id]
    });

    await cancelSupersededScheduledEvents(shipment.id, statusCode);
    await recomputeShipmentEstimatedDates(shipment.id);

    const origin = new URL(req.url).origin;
    const hasRealShopifyFulfillment =
      shipment.shopifyFulfillmentId &&
      !shipment.shopifyFulfillmentId.startsWith('local_') &&
      !shipment.shopifyFulfillmentId.startsWith('synced_') &&
      !shipment.shopifyFulfillmentId.startsWith('demo_');

    if (
      statusCode !== 'PREPARING' &&
      shipment.shopifyStoreId &&
      shipment.shopifyOrderId &&
      !hasRealShopifyFulfillment
    ) {
      await approveAndPushFulfillmentToShopify(shipment.id, origin, false).catch(() => {});
    }

    await sendShipmentUpdateEmail({
      shipmentId: shipment.id,
      statusCode,
      eventTitleEs: titleEs,
      eventDescriptionEs: descriptionEs,
      eventLocation: locationLabel,
      fallbackOrigin: new URL(req.url).origin
    });

    const updated = await getShipmentById(shipment.id);
    return NextResponse.json({ ok: true, shipment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao registrar evento.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
