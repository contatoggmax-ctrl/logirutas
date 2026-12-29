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

  const baseForEta = shipment.orderCreatedAt || shipment.createdAt;
  let { estimatedMin, estimatedMax } = calculateEstimatedDelivery(baseForEta, model, {
    partnerHandoffEnabled: shipment.partnerHandoffEnabled || hasPartnerEvent,
    absentRetryEnabled: shipment.absentRetryEnabled || hasAttemptFailedEvent
  });

  // If an older undelivered order's original ETA window already passed, roll ETA smoothly forward from today so public tracking always shows an active, credible window
  if (shipment.currentStatus !== 'DELIVERED' && new Date(estimatedMax).getTime() < Date.now()) {
    const rolled = calculateEstimatedDelivery(new Date().toISOString(), model, {
      partnerHandoffEnabled: shipment.partnerHandoffEnabled || hasPartnerEvent,
      absentRetryEnabled: shipment.absentRetryEnabled || hasAttemptFailedEvent
    });
    estimatedMin = rolled.estimatedMin;
    estimatedMax = rolled.estimatedMax;
  }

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
 * Generates scheduled events from `baseIso || shipment.orderCreatedAt || shipment.createdAt`, seamlessly:
 *  1. Materializing any steps whose natural elapsed timestamp is already <= now directly into `tracking_events`
 *     (so orders purchased days ago immediately display realistic historical transit movement for carrier/Appmax audits).
 *  2. Guaranteeing at least an active dispatch/classification movement beyond raw label creation so codes never look stagnant.
 *  3. Incorporating `PARTNER_CARRIER_TRANSFER` (+24h) and `absentRetryEnabled` 3-attempt cycles when enabled.
 */
export async function scheduleHybridAutoEvents(shipmentId: string, baseIso?: string): Promise<number> {
  const db = await getDb();
  const shipment = await getShipmentById(shipmentId);
  if (!shipment) return 0;

  await recomputeShipmentEstimatedDates(shipmentId);

  if (!shipment.autoProgression || shipment.currentStatus === 'DELIVERED') return 0;

  const model = await getShippingModelById(shipment.shippingModelId);
  if (!model || !model.autoRules || model.autoRules.length === 0) return 0;

  await db.execute({
    sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE shipment_id = ? AND state = 'PENDING'`,
    args: [shipmentId]
  });

  const effectiveBaseIso = baseIso || shipment.orderCreatedAt || shipment.createdAt;
  const parsedStartMs = new Date(effectiveBaseIso).getTime();
  const nowMs = Date.now();
  const startMs = Number.isFinite(parsedStartMs) ? Math.min(parsedStartMs, nowMs) : nowMs;
  const nowIso = new Date(nowMs).toISOString();

  // Align initial PREPARING event timestamp with the real order purchase timestamp if it was stamped later
  if (startMs < nowMs - 60_000) {
    await db
      .execute({
        sql: `UPDATE tracking_events
              SET occurred_at = ?
              WHERE shipment_id = ? AND status_code = 'PREPARING' AND occurred_at > ?`,
        args: [new Date(startMs).toISOString(), shipmentId, new Date(startMs + 60_000).toISOString()]
      })
      .catch(() => {});
  }

  const existingStatusCodes = new Set(
    (shipment.events || []).map((ev) => ev.statusCode)
  );
  let currentRank = STATUS_METADATA[shipment.currentStatus]?.orderRank || 10;
  let highestPublishedStatus: ShipmentStatus = shipment.currentStatus;
  let publishedRetroCount = 0;
  let count = 0;

  let extraShiftHours = 0;
  let lastHubScheduledMs = nowMs + 6 * 3600_000;

  const ctxBase = {
    countryCode: shipment.countryCode,
    city: shipment.city,
    state: shipment.state,
    neighborhood: shipment.neighborhood
  };

  const publishOrScheduleStep = async (
    stepStatus: ShipmentStatus,
    naturalMs: number
  ) => {
    const stepMeta = STATUS_METADATA[stepStatus];
    if (!stepMeta) return;
    if (stepMeta.orderRank <= currentRank && existingStatusCodes.has(stepStatus)) {
      return;
    }

    const tpl = buildStatusTemplateEs(stepStatus, ctxBase);

    if (naturalMs <= nowMs) {
      if (!existingStatusCodes.has(stepStatus)) {
        await db.execute({
          sql: `INSERT INTO tracking_events (
            id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'AUTO', ?, ?)`,
          args: [
            crypto.randomUUID(),
            shipmentId,
            stepStatus,
            tpl.titleEs,
            tpl.descriptionEs,
            tpl.locationLabel,
            new Date(naturalMs).toISOString(),
            nowIso
          ]
        });
        existingStatusCodes.add(stepStatus);
        publishedRetroCount++;
      }
      if (stepMeta.orderRank > currentRank) {
        currentRank = stepMeta.orderRank;
        highestPublishedStatus = stepStatus;
      }
      lastHubScheduledMs = naturalMs;
    } else {
      lastHubScheduledMs = naturalMs;
      await db.execute({
        sql: `INSERT INTO scheduled_events (
          id, shipment_id, status_code, title_es, description_es, location_label, scheduled_for, state
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
        args: [
          crypto.randomUUID(),
          shipmentId,
          stepStatus,
          tpl.titleEs,
          tpl.descriptionEs,
          tpl.locationLabel,
          new Date(naturalMs).toISOString()
        ]
      });
      count++;
    }
  };

  for (const rule of model.autoRules) {
    const ruleMeta = STATUS_METADATA[rule.statusCode];
    if (!ruleMeta) continue;

    if (
      rule.statusCode === 'AT_DESTINATION_HUB' &&
      shipment.partnerHandoffEnabled &&
      currentRank < STATUS_METADATA.PARTNER_CARRIER_TRANSFER.orderRank
    ) {
      const partnerOffsetHours = Math.max(2, rule.offsetHours - 2);
      const jitterPartner = 5 + Math.floor(Math.random() * 19);
      const partnerNaturalMs =
        startMs + partnerOffsetHours * 3600_000 + jitterPartner * 60_000;
      await publishOrScheduleStep('PARTNER_CARRIER_TRANSFER', partnerNaturalMs);
      extraShiftHours += 24;
    }

    if (ruleMeta.orderRank <= currentRank) continue;

    const jitterMinutes = 4 + Math.floor(Math.random() * 23);
    const effectiveHours = rule.offsetHours + extraShiftHours;
    const naturalMs = startMs + effectiveHours * 3600_000 + jitterMinutes * 60_000;
    await publishOrScheduleStep(rule.statusCode, naturalMs);
  }

  // Ensure brand-new orders still show concrete physical dispatch movement immediately (never stuck on single label-created line for audits)
  if (
    highestPublishedStatus === 'PREPARING' &&
    !existingStatusCodes.has('DISPATCHED') &&
    shipment.shopifySyncStatus !== 'PENDING_APPROVAL'
  ) {
    const dispatchMs =
      nowMs - startMs > 15 * 60_000
        ? startMs + Math.min(45 * 60_000, Math.floor((nowMs - startMs) * 0.6))
        : nowMs;
    const dispTpl = buildStatusTemplateEs('DISPATCHED', ctxBase);

    // Ensure PREPARING sits slightly before DISPATCHED so chronological sorting is clean
    if (nowMs - startMs <= 15 * 60_000) {
      const prepIso = new Date(nowMs - 14 * 60_000).toISOString();
      await db
        .execute({
          sql: `UPDATE tracking_events SET occurred_at = ? WHERE shipment_id = ? AND status_code = 'PREPARING'`,
          args: [prepIso, shipmentId]
        })
        .catch(() => {});
    }

    await db.execute({
      sql: `INSERT INTO tracking_events (
        id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
      ) VALUES (?, ?, 'DISPATCHED', ?, ?, ?, 'AUTO', ?, ?)`,
      args: [
        crypto.randomUUID(),
        shipmentId,
        dispTpl.titleEs,
        dispTpl.descriptionEs,
        dispTpl.locationLabel,
        new Date(dispatchMs).toISOString(),
        nowIso
      ]
    });
    await db.execute({
      sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE shipment_id = ? AND state = 'PENDING' AND status_code = 'DISPATCHED'`,
      args: [shipmentId]
    });
    highestPublishedStatus = 'DISPATCHED';
    currentRank = STATUS_METADATA.DISPATCHED.orderRank;
    publishedRetroCount++;
  }

  if (publishedRetroCount > 0 || highestPublishedStatus !== shipment.currentStatus) {
    await db.execute({
      sql: `UPDATE shipments SET current_status = ?, updated_at = ? WHERE id = ?`,
      args: [highestPublishedStatus, nowIso, shipmentId]
    });
    await recomputeShipmentEstimatedDates(shipmentId);
  }

  if (shipment.absentRetryEnabled && (highestPublishedStatus as ShipmentStatus) !== 'DELIVERED') {
    const firstAttemptMs = Math.max(nowMs + 30 * 60_000, lastHubScheduledMs + 3 * 3600_000);
    count += await scheduleAbsentRetryCycleFromDeliveryStart(
      { ...shipment, currentStatus: highestPublishedStatus },
      firstAttemptMs,
      highestPublishedStatus === 'OUT_FOR_DELIVERY'
    );
  } else {
    await refreshNextAttemptPointer(shipmentId);
  }

  return count + publishedRetroCount;
}

/**
 * Ensures any existing shipment (especially previously imported Appmax batches) has active transit movement
 * consistent with its purchase date before being rendered to customers or gateway compliance reviewers.
 */
export async function ensureShipmentHasActiveMovement(shipmentId: string): Promise<void> {
  const shipment = await getShipmentById(shipmentId);
  if (!shipment) return;
  if (shipment.currentStatus === 'DELIVERED') return;
  if (shipment.shopifySyncStatus === 'PENDING_APPROVAL') return;

  const eventCount = shipment.events?.length || 0;
  const baseIso = shipment.orderCreatedAt || shipment.createdAt;
  const ageHours = (Date.now() - new Date(baseIso).getTime()) / 3600_000;

  const needsBackfill =
    shipment.currentStatus === 'PREPARING' ||
    eventCount <= 1 ||
    (ageHours >= 30 &&
      shipment.currentStatus === 'DISPATCHED' &&
      eventCount <= 2);

  if (needsBackfill) {
    await scheduleHybridAutoEvents(shipmentId, baseIso);
  }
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
