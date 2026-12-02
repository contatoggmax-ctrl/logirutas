import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import { getShipmentById, getShippingModelById } from '@/lib/db/queries';
import { buildStatusTemplateEs, STATUS_METADATA } from '@/lib/constants/statuses';
import { calculateEstimatedDelivery, formatFullDayEs } from '@/lib/utils/dates';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';
import { Shipment, ShipmentStatus } from '@/lib/types';

/**
 * Recomputes `estimated_min` and `estimated_max` from the shipment's exact `createdAt`
 * summing base SLA + (+24h if partnerHandoff active/occurred) + (+5 business days if absentRetry active/occurred).
 */
export async function recomputeShipmentEstimatedDates(shipmentId: string): Promise<void> {
  const db = await getDb();
  const shipment = await getShipmentById(shipmentId);
  if (!shipment) return;

  const model = (await getShippingModelById(shipment.shippingModelId)) || {
    unit: 'hours' as const,
    minValue: 24,
    maxValue: 48
  };

  const hasPartnerEvent = (shipment.events || []).some(
    (e) => e.statusCode === 'PARTNER_CARRIER_TRANSFER'
  );
  const hasAttemptFailedEvent = (shipment.events || []).some(
    (e) => e.statusCode === 'DELIVERY_ATTEMPT_FAILED'
  );

  const { estimatedMin, estimatedMax } = calculateEstimatedDelivery(shipment.createdAt, model, {
    partnerHandoffEnabled: shipment.partnerHandoffEnabled || hasPartnerEvent,
    absentRetryEnabled: shipment.absentRetryEnabled || hasAttemptFailedEvent
  });

  await db.execute({
    sql: `UPDATE shipments SET estimated_min = ?, estimated_max = ?, updated_at = ? WHERE id = ?`,
    args: [estimatedMin, estimatedMax, new Date().toISOString(), shipmentId]
  });
}

async function refreshNextAttemptPointer(shipmentId: string): Promise<void> {
  const db = await getDb();
  const nextOutRes = await db.execute({
    sql: `SELECT scheduled_for FROM scheduled_events
          WHERE shipment_id = ? AND state = 'PENDING' AND status_code = 'OUT_FOR_DELIVERY'
          ORDER BY scheduled_for ASC LIMIT 1`,
    args: [shipmentId]
  });

  const nextAttemptIso = nextOutRes.rows[0] ? String(nextOutRes.rows[0].scheduled_for) : null;
  await db.execute({
    sql: `UPDATE shipments SET next_attempt_at = ? WHERE id = ?`,
    args: [nextAttemptIso, shipmentId]
  });
}

/**
 * Schedules the 3-attempt cycle starting from the moment a shipment goes OUT_FOR_DELIVERY
 * (Attempt 1 now -> +3h Nobody home / Return to local agency -> +24h Attempt 2 -> +27h Nobody home -> +48h Attempt 3).
 */
export async function scheduleAbsentRetryCycleFromDeliveryStart(
  shipment: Shipment,
  firstAttemptStartMs: number,
  alreadyEmittedAttempt1: boolean
): Promise<number> {
  const db = await getDb();
  let inserted = 0;

  const tAttempt1 = firstAttemptStartMs;
  const tFail1 = tAttempt1 + 3 * 3600_000 + 12 * 60_000;
  const tAttempt2 = tAttempt1 + 24 * 3600_000;
  const tFail2 = tAttempt2 + 3 * 3600_000 + 18 * 60_000;
  const tAttempt3 = tAttempt1 + 48 * 3600_000;

  const ctxBase = {
    countryCode: shipment.countryCode,
    city: shipment.city,
    state: shipment.state,
    neighborhood: shipment.neighborhood
  };

  const steps: {
    ms: number;
    status: ShipmentStatus;
    attemptNumber: number;
    nextAttemptIso?: string;
  }[] = [];

  if (!alreadyEmittedAttempt1) {
    steps.push({ ms: tAttempt1, status: 'OUT_FOR_DELIVERY', attemptNumber: 1 });
  }
  steps.push({
    ms: tFail1,
    status: 'DELIVERY_ATTEMPT_FAILED',
    attemptNumber: 1,
    nextAttemptIso: new Date(tAttempt2).toISOString()
  });
  steps.push({ ms: tAttempt2, status: 'OUT_FOR_DELIVERY', attemptNumber: 2 });
  steps.push({
    ms: tFail2,
    status: 'DELIVERY_ATTEMPT_FAILED',
    attemptNumber: 2,
    nextAttemptIso: new Date(tAttempt3).toISOString()
  });
  steps.push({ ms: tAttempt3, status: 'OUT_FOR_DELIVERY', attemptNumber: 3 });

  for (const st of steps) {
    const tpl = buildStatusTemplateEs(st.status, {
      ...ctxBase,
      attemptNumber: st.attemptNumber,
      nextAttemptFormattedEs: st.nextAttemptIso
        ? formatFullDayEs(st.nextAttemptIso, shipment.countryCode)
        : undefined
    });

    await db.execute({
      sql: `INSERT INTO scheduled_events (
        id, shipment_id, status_code, title_es, description_es, location_label, scheduled_for, state
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      args: [
        crypto.randomUUID(),
        shipment.id,
        st.status,
        tpl.titleEs,
        tpl.descriptionEs,
        tpl.locationLabel,
        new Date(st.ms).toISOString()
      ]
    });
    inserted++;
  }

  await refreshNextAttemptPointer(shipment.id);
  return inserted;
}

/**
 * Generates scheduled events from `shipment.createdAt` (or `baseIso`), seamlessly incorporating:
 *  1. `PARTNER_CARRIER_TRANSFER` (+24h shift to subsequent steps) when `partnerHandoffEnabled` is true.
 *  2. Full 3-attempt delivery sequence (`0h`, `+24h`, `+48h` with agency returns & exact dates) when `absentRetryEnabled` is true.
 */
export async function scheduleHybridAutoEvents(shipmentId: string, baseIso?: string): Promise<number> {
  const db = await getDb();
  const shipment = await getShipmentById(shipmentId);
  if (!shipment) return 0;

  await recomputeShipmentEstimatedDates(shipmentId);

  if (!shipment.autoProgression) return 0;

  const model = await getShippingModelById(shipment.shippingModelId);
  if (!model || !model.autoRules || model.autoRules.length === 0) return 0;

  await db.execute({
    sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE shipment_id = ? AND state = 'PENDING'`,
    args: [shipmentId]
  });

  const startMs = baseIso ? new Date(baseIso).getTime() : new Date(shipment.createdAt).getTime();
  const nowMs = Date.now();
  const currentRank = STATUS_METADATA[shipment.currentStatus]?.orderRank || 10;
  let count = 0;

  // Determine offset of IN_TRANSIT and AT_DESTINATION_HUB so we can inject PARTNER_CARRIER_TRANSFER (+24h)
  let extraShiftHours = 0;
  let lastHubScheduledMs = nowMs + 6 * 3600_000;

  for (const rule of model.autoRules) {
    const ruleMeta = STATUS_METADATA[rule.statusCode];
    if (!ruleMeta) continue;

    // Inject Partner Carrier Transfer right before AT_DESTINATION_HUB if enabled
    if (
      rule.statusCode === 'AT_DESTINATION_HUB' &&
      shipment.partnerHandoffEnabled &&
      currentRank < STATUS_METADATA.PARTNER_CARRIER_TRANSFER.orderRank
    ) {
      const partnerOffsetHours = Math.max(2, rule.offsetHours - 2);
      const jitterPartner = 5 + Math.floor(Math.random() * 19);
      const partnerMs = Math.max(
        nowMs + 15 * 60_000,
        startMs + partnerOffsetHours * 3600_000 + jitterPartner * 60_000
      );

      const partnerTpl = buildStatusTemplateEs('PARTNER_CARRIER_TRANSFER', {
        countryCode: shipment.countryCode,
        city: shipment.city,
        state: shipment.state,
        neighborhood: shipment.neighborhood
      });

      await db.execute({
        sql: `INSERT INTO scheduled_events (
          id, shipment_id, status_code, title_es, description_es, location_label, scheduled_for, state
        ) VALUES (?, ?, 'PARTNER_CARRIER_TRANSFER', ?, ?, ?, ?, 'PENDING')`,
        args: [
          crypto.randomUUID(),
          shipmentId,
          partnerTpl.titleEs,
          partnerTpl.descriptionEs,
          partnerTpl.locationLabel,
          new Date(partnerMs).toISOString()
        ]
      });
      count++;
      extraShiftHours += 24;
    }

    if (ruleMeta.orderRank <= currentRank) continue;

    const jitterMinutes = 4 + Math.floor(Math.random() * 23);
    const effectiveHours = rule.offsetHours + extraShiftHours;
    const scheduledMs = Math.max(
      nowMs + 20 * 60_000,
      startMs + effectiveHours * 3600_000 + jitterMinutes * 60_000
    );
    lastHubScheduledMs = scheduledMs;

    const tpl = buildStatusTemplateEs(rule.statusCode, {
      countryCode: shipment.countryCode,
      city: shipment.city,
      state: shipment.state,
      neighborhood: shipment.neighborhood
    });

    await db.execute({
      sql: `INSERT INTO scheduled_events (
        id, shipment_id, status_code, title_es, description_es, location_label, scheduled_for, state
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      args: [
        crypto.randomUUID(),
        shipmentId,
        rule.statusCode,
        tpl.titleEs,
        tpl.descriptionEs,
        tpl.locationLabel,
        new Date(scheduledMs).toISOString()
      ]
    });
    count++;
  }

  // If Absent Recipient 3-Attempt Retry option is enabled on this order/SLA, schedule the 3 attempts (+0h, +24h, +48h) after local agency arrival!
  if (shipment.absentRetryEnabled && shipment.currentStatus !== 'DELIVERED') {
    const firstAttemptMs = Math.max(nowMs + 30 * 60_000, lastHubScheduledMs + 3 * 3600_000);
    count += await scheduleAbsentRetryCycleFromDeliveryStart(
      shipment,
      firstAttemptMs,
      shipment.currentStatus === 'OUT_FOR_DELIVERY'
    );
  } else {
    await refreshNextAttemptPointer(shipmentId);
  }

  return count;
}

export async function processDueScheduledEvents(shipmentId?: string): Promise<number> {
  const db = await getDb();
  const nowIso = new Date().toISOString();

  const res = shipmentId
    ? await db.execute({
        sql: `SELECT se.*, s.current_status, s.auto_progression, s.attempt_count
              FROM scheduled_events se
              JOIN shipments s ON s.id = se.shipment_id
              WHERE se.state = 'PENDING' AND se.scheduled_for <= ? AND se.shipment_id = ?
              ORDER BY se.scheduled_for ASC`,
        args: [nowIso, shipmentId]
      })
    : await db.execute({
        sql: `SELECT se.*, s.current_status, s.auto_progression, s.attempt_count
              FROM scheduled_events se
              JOIN shipments s ON s.id = se.shipment_id
              WHERE se.state = 'PENDING' AND se.scheduled_for <= ?
              ORDER BY se.scheduled_for ASC`,
        args: [nowIso]
      });

  if (res.rows.length === 0) return 0;

  let published = 0;
  const touchedShipments = new Set<string>();

  for (const row of res.rows) {
    const schedId = String(row.id);
    const sId = String(row.shipment_id);
    const targetStatus = String(row.status_code) as ShipmentStatus;
    const currentStatus = String(row.current_status) as ShipmentStatus;
    const autoProg = Number(row.auto_progression) === 1;

    if (!autoProg) continue;

    if (currentStatus === 'DELIVERED') {
      await db.execute({
        sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE id = ?`,
        args: [schedId]
      });
      continue;
    }

    const currentRank = STATUS_METADATA[currentStatus]?.orderRank || 0;
    const targetRank = STATUS_METADATA[targetStatus]?.orderRank || 0;
    const isRetryLoopEvent =
      (targetStatus === 'OUT_FOR_DELIVERY' || targetStatus === 'DELIVERY_ATTEMPT_FAILED') &&
      (currentStatus === 'OUT_FOR_DELIVERY' || currentStatus === 'DELIVERY_ATTEMPT_FAILED');

    if (!isRetryLoopEvent && targetRank < currentRank) {
      await db.execute({
        sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE id = ?`,
        args: [schedId]
      });
      continue;
    }

    const scheduledFor = String(row.scheduled_for);
    await db.execute({
      sql: `INSERT INTO tracking_events (
        id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'AUTO', ?, ?)`,
      args: [
        crypto.randomUUID(),
        sId,
        targetStatus,
        String(row.title_es),
        String(row.description_es),
        String(row.location_label),
        scheduledFor,
        nowIso
      ]
    });

    await db.execute({
      sql: `UPDATE scheduled_events SET state = 'PUBLISHED' WHERE id = ?`,
      args: [schedId]
    });

    const incAttempt = targetStatus === 'OUT_FOR_DELIVERY' ? 1 : 0;
    await db.execute({
      sql: `UPDATE shipments
            SET current_status = ?,
                attempt_count = attempt_count + ?,
                updated_at = ?
            WHERE id = ?`,
      args: [targetStatus, incAttempt, nowIso, sId]
    });

    touchedShipments.add(sId);
    published++;
  }

  for (const sId of touchedShipments) {
    await refreshNextAttemptPointer(sId);
    await recomputeShipmentEstimatedDates(sId);
    const latest = await getShipmentById(sId);
    if (latest) {
      await sendShipmentUpdateEmail({
        shipmentId: sId,
        statusCode: latest.currentStatus
      });
    }
  }

  return published;
}

export async function cancelSupersededScheduledEvents(
  shipmentId: string,
  manualStatus: ShipmentStatus
): Promise<void> {
  const db = await getDb();
  const newMeta = STATUS_METADATA[manualStatus];
  if (!newMeta) return;

  if (manualStatus === 'DELIVERED') {
    await db.execute({
      sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE shipment_id = ? AND state = 'PENDING'`,
      args: [shipmentId]
    });
    await db.execute({
      sql: `UPDATE shipments SET next_attempt_at = NULL WHERE id = ?`,
      args: [shipmentId]
    });
    return;
  }

  const pending = await db.execute({
    sql: `SELECT id, status_code FROM scheduled_events WHERE shipment_id = ? AND state = 'PENDING'`,
    args: [shipmentId]
  });

  for (const r of pending.rows) {
    const st = String(r.status_code) as ShipmentStatus;
    const rank = STATUS_METADATA[st]?.orderRank || 0;
    if (rank < newMeta.orderRank) {
      await db.execute({
        sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE id = ?`,
        args: [String(r.id)]
      });
    }
  }

  await refreshNextAttemptPointer(shipmentId);
}

export async function triggerScheduledEventNow(scheduledEventId: string): Promise<boolean> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT * FROM scheduled_events WHERE id = ? AND state = 'PENDING'`,
    args: [scheduledEventId]
  });
  if (res.rows.length === 0) return false;

  const row = res.rows[0];
  const nowIso = new Date().toISOString();
  const shipmentId = String(row.shipment_id);
  const statusCode = String(row.status_code) as ShipmentStatus;

  await db.execute({
    sql: `INSERT INTO tracking_events (
      id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'AUTO', ?, ?)`,
    args: [
      crypto.randomUUID(),
      shipmentId,
      statusCode,
      String(row.title_es),
      String(row.description_es),
      String(row.location_label),
      nowIso,
      nowIso
    ]
  });

  await db.execute({
    sql: `UPDATE scheduled_events SET state = 'PUBLISHED', scheduled_for = ? WHERE id = ?`,
    args: [nowIso, scheduledEventId]
  });

  const incAttempt = statusCode === 'OUT_FOR_DELIVERY' ? 1 : 0;
  await db.execute({
    sql: `UPDATE shipments
          SET current_status = ?,
              attempt_count = attempt_count + ?,
              updated_at = ?
          WHERE id = ?`,
    args: [statusCode, incAttempt, nowIso, shipmentId]
  });

  await refreshNextAttemptPointer(shipmentId);
  await recomputeShipmentEstimatedDates(shipmentId);
  await sendShipmentUpdateEmail({
    shipmentId,
    statusCode,
    eventTitleEs: String(row.title_es),
    eventDescriptionEs: String(row.description_es),
    eventLocation: String(row.location_label)
  });
  return true;
}
