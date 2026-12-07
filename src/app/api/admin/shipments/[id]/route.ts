import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { createUuid, getPortalSettings, getProductById, getShipmentById } from '@/lib/db/queries';
import { buildStatusTemplateEs, STATUS_METADATA } from '@/lib/constants/statuses';
import {
  cancelSupersededScheduledEvents,
  processDueScheduledEvents,
  recomputeShipmentEstimatedDates,
  scheduleAbsentRetryCycleFromDeliveryStart,
  scheduleHybridAutoEvents
} from '@/lib/automation/engine';
import { formatFullDayEs } from '@/lib/utils/dates';
import { sendShipmentUpdateEmail } from '@/lib/email/mailer';
import { approveAndPushFulfillmentToShopify } from '@/lib/shopify/sync';
import { ShipmentStatus } from '@/lib/types';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await processDueScheduledEvents(id);
    const shipment = await getShipmentById(id);
    if (!shipment) {
      return NextResponse.json({ error: 'Rastreio não encontrado.' }, { status: 404 });
    }
    const settings = await getPortalSettings();
    return NextResponse.json({ shipment, settings });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao buscar rastreio.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const db = await getDb();
    const shipment = await getShipmentById(id);
    if (!shipment) {
      return NextResponse.json({ error: 'Rastreio não encontrado.' }, { status: 404 });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const origin = new URL(req.url).origin;

    // 1-Click Manual Resend of Current Status Email via Google Workspace
    if (body.action === 'SEND_CURRENT_STATUS_EMAIL') {
      const emailRes = await sendShipmentUpdateEmail({
        shipmentId: shipment.id,
        statusCode: shipment.currentStatus,
        forceSend: true,
        fallbackOrigin: origin
      });
      if (!emailRes.sent) {
        return NextResponse.json(
          { error: emailRes.reason || 'Configure suas credenciais Google Workspace em Configurações.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, sent: true });
    }

    // 1-Click Action: Trigger Partner Carrier Transfer (+24h) right now
    if (body.action === 'TRIGGER_PARTNER_HANDOFF') {
      const tpl = buildStatusTemplateEs('PARTNER_CARRIER_TRANSFER', {
        countryCode: shipment.countryCode,
        city: shipment.city,
        state: shipment.state,
        neighborhood: shipment.neighborhood
      });

      await db.execute({
        sql: `INSERT INTO tracking_events (
          id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
        ) VALUES (?, ?, 'PARTNER_CARRIER_TRANSFER', ?, ?, ?, 'MANUAL', ?, ?)`,
        args: [
          createUuid(),
          shipment.id,
          tpl.titleEs,
          tpl.descriptionEs,
          tpl.locationLabel,
          nowIso,
          nowIso
        ]
      });

      await db.execute({
        sql: `UPDATE shipments
              SET current_status = 'PARTNER_CARRIER_TRANSFER',
                  partner_handoff_enabled = 1,
                  updated_at = ?
              WHERE id = ?`,
        args: [nowIso, shipment.id]
      });

      await recomputeShipmentEstimatedDates(shipment.id);
      await cancelSupersededScheduledEvents(shipment.id, 'PARTNER_CARRIER_TRANSFER');
      await sendShipmentUpdateEmail({
        shipmentId: shipment.id,
        statusCode: 'PARTNER_CARRIER_TRANSFER',
        eventTitleEs: tpl.titleEs,
        eventDescriptionEs: tpl.descriptionEs,
        eventLocation: tpl.locationLabel,
        fallbackOrigin: origin
      });

      const updated = await getShipmentById(shipment.id);
      return NextResponse.json({ ok: true, shipment: updated });
    }

    // 1-Click Action: Trigger Absent Recipient -> Return to Agency + Schedule +24h & +48h retries (+5 business days)
    if (body.action === 'TRIGGER_ABSENT_RETRY') {
      const currentAttempt = Math.max(1, shipment.attemptCount || 1);
      const nextAttemptMs = nowMs + 24 * 3600_000;
      const nextAttemptIso = new Date(nextAttemptMs).toISOString();

      const tpl = buildStatusTemplateEs('DELIVERY_ATTEMPT_FAILED', {
        countryCode: shipment.countryCode,
        city: shipment.city,
        state: shipment.state,
        neighborhood: shipment.neighborhood,
        attemptNumber: currentAttempt,
        nextAttemptFormattedEs: formatFullDayEs(nextAttemptIso, shipment.countryCode)
      });

      await db.execute({
        sql: `INSERT INTO tracking_events (
          id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
        ) VALUES (?, ?, 'DELIVERY_ATTEMPT_FAILED', ?, ?, ?, 'MANUAL', ?, ?)`,
        args: [
          createUuid(),
          shipment.id,
          tpl.titleEs,
          tpl.descriptionEs,
          tpl.locationLabel,
          nowIso,
          nowIso
        ]
      });

      // Cancel pending delivery retries and schedule Attempt 2 (+24h) and Attempt 3 (+48h)
      await db.execute({
        sql: `UPDATE scheduled_events
              SET state = 'CANCELLED'
              WHERE shipment_id = ? AND state = 'PENDING' AND status_code IN ('OUT_FOR_DELIVERY', 'DELIVERY_ATTEMPT_FAILED')`,
        args: [shipment.id]
      });

      const att2Ms = nowMs + 24 * 3600_000;
      const fail2Ms = att2Ms + 3 * 3600_000 + 15 * 60_000;
      const att3Ms = nowMs + 48 * 3600_000;

      const ctxBase = {
        countryCode: shipment.countryCode,
        city: shipment.city,
        state: shipment.state,
        neighborhood: shipment.neighborhood
      };

      const queuedSteps: {
        ms: number;
        st: ShipmentStatus;
        attemptNum: number;
        nextIso?: string;
      }[] = [
        { ms: att2Ms, st: 'OUT_FOR_DELIVERY', attemptNum: currentAttempt + 1 },
        {
          ms: fail2Ms,
          st: 'DELIVERY_ATTEMPT_FAILED',
          attemptNum: currentAttempt + 1,
          nextIso: new Date(att3Ms).toISOString()
        },
        { ms: att3Ms, st: 'OUT_FOR_DELIVERY', attemptNum: currentAttempt + 2 }
      ];

      for (const q of queuedSteps) {
        const qTpl = buildStatusTemplateEs(q.st, {
          ...ctxBase,
          attemptNumber: q.attemptNum,
          nextAttemptFormattedEs: q.nextIso
            ? formatFullDayEs(q.nextIso, shipment.countryCode)
            : undefined
        });
        await db.execute({
          sql: `INSERT INTO scheduled_events (
            id, shipment_id, status_code, title_es, description_es, location_label, scheduled_for, state
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
          args: [
            createUuid(),
            shipment.id,
            q.st,
            qTpl.titleEs,
            qTpl.descriptionEs,
            qTpl.locationLabel,
            new Date(q.ms).toISOString()
          ]
        });
      }

      await db.execute({
        sql: `UPDATE shipments
              SET current_status = 'DELIVERY_ATTEMPT_FAILED',
                  absent_retry_enabled = 1,
                  auto_progression = 1,
                  attempt_count = ?,
                  next_attempt_at = ?,
                  updated_at = ?
              WHERE id = ?`,
        args: [currentAttempt, nextAttemptIso, nowIso, shipment.id]
      });

      await recomputeShipmentEstimatedDates(shipment.id);
      await sendShipmentUpdateEmail({
        shipmentId: shipment.id,
        statusCode: 'DELIVERY_ATTEMPT_FAILED',
        eventTitleEs: tpl.titleEs,
        eventDescriptionEs: tpl.descriptionEs,
        eventLocation: tpl.locationLabel,
        fallbackOrigin: origin
      });
      const updated = await getShipmentById(shipment.id);
      return NextResponse.json({ ok: true, shipment: updated });
    }

    // Quick 1-click "ADVANCE_NEXT_STATUS" action from Dashboard
    if (body.action === 'ADVANCE_NEXT_STATUS') {
      let nextStatus = STATUS_METADATA[shipment.currentStatus]?.nextLogicalStatus;
      if (shipment.currentStatus === 'IN_TRANSIT' && shipment.partnerHandoffEnabled) {
        nextStatus = 'PARTNER_CARRIER_TRANSFER';
      }

      if (!nextStatus) {
        return NextResponse.json(
          { error: 'Este pedido já está no estágio final (Entregue).' },
          { status: 400 }
        );
      }

      const nextAttemptNumber =
        nextStatus === 'OUT_FOR_DELIVERY' ? (shipment.attemptCount || 0) + 1 : undefined;

      const tpl = buildStatusTemplateEs(nextStatus, {
        countryCode: shipment.countryCode,
        city: shipment.city,
        state: shipment.state,
        neighborhood: shipment.neighborhood,
        attemptNumber: nextAttemptNumber
      });

      await db.execute({
        sql: `INSERT INTO tracking_events (
          id, shipment_id, status_code, title_es, description_es, location_label, source, occurred_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?)`,
        args: [
          createUuid(),
          shipment.id,
          nextStatus,
          tpl.titleEs,
          tpl.descriptionEs,
          tpl.locationLabel,
          nowIso,
          nowIso
        ]
      });

      const incAttempt = nextStatus === 'OUT_FOR_DELIVERY' ? 1 : 0;
      await db.execute({
        sql: `UPDATE shipments
              SET current_status = ?,
                  attempt_count = attempt_count + ?,
                  delivered_at = CASE WHEN ? = 'DELIVERED' THEN ? ELSE delivered_at END,
                  updated_at = ?
              WHERE id = ?`,
        args: [nextStatus, incAttempt, nextStatus, nowIso, nowIso, shipment.id]
      });

      await cancelSupersededScheduledEvents(shipment.id, nextStatus);

      // If it just went OUT_FOR_DELIVERY for the 1st time and absentRetryEnabled is ON, schedule the 3-attempt retry loop!
      if (
        nextStatus === 'OUT_FOR_DELIVERY' &&
        shipment.absentRetryEnabled &&
        (shipment.attemptCount || 0) === 0
      ) {
        const refreshed = await getShipmentById(shipment.id);
        if (refreshed) {
          await scheduleAbsentRetryCycleFromDeliveryStart(refreshed, nowMs, true);
        }
      }

      await recomputeShipmentEstimatedDates(shipment.id);

      // Automatically push fulfillment + tracking number to Shopify if not genuinely fulfilled on Shopify yet!
      let shopifyPushWarning: string | null = null;
      const hasRealShopifyFulfillment =
        shipment.shopifyFulfillmentId &&
        !shipment.shopifyFulfillmentId.startsWith('local_') &&
        !shipment.shopifyFulfillmentId.startsWith('synced_') &&
        !shipment.shopifyFulfillmentId.startsWith('demo_');

      if (shipment.shopifyStoreId && shipment.shopifyOrderId && !hasRealShopifyFulfillment) {
        try {
          await approveAndPushFulfillmentToShopify(shipment.id, origin, false);
        } catch (pushErr) {
          shopifyPushWarning =
            pushErr instanceof Error ? pushErr.message : 'Falha ao marcar como processado na Shopify.';
        }
      }

      await sendShipmentUpdateEmail({
        shipmentId: shipment.id,
        statusCode: nextStatus,
        eventTitleEs: tpl.titleEs,
        eventDescriptionEs: tpl.descriptionEs,
        eventLocation: tpl.locationLabel,
        fallbackOrigin: origin
      });

      const updated = await getShipmentById(shipment.id);
      return NextResponse.json({ ok: true, shipment: updated, shopifyPushWarning });
    }

    // Standard PATCH for updating fields & toggling contingency flags
    const trackingCode = body.trackingCode
      ? String(body.trackingCode).trim().toUpperCase()
      : shipment.trackingCode;

    if (trackingCode !== shipment.trackingCode) {
      const check = await db.execute({
        sql: 'SELECT id FROM shipments WHERE UPPER(tracking_code) = ? AND id != ?',
        args: [trackingCode, shipment.id]
      });
      if (check.rows.length > 0) {
        return NextResponse.json(
          { error: 'Este código de rastreio já está em uso.' },
          { status: 409 }
        );
      }
    }

    const shippingModelId = body.shippingModelId || shipment.shippingModelId;
    const autoProgression =
      typeof body.autoProgression === 'boolean' ? body.autoProgression : shipment.autoProgression;
    const partnerHandoffEnabled =
      typeof body.partnerHandoffEnabled === 'boolean'
        ? body.partnerHandoffEnabled
        : shipment.partnerHandoffEnabled;
    const absentRetryEnabled =
      typeof body.absentRetryEnabled === 'boolean'
        ? body.absentRetryEnabled
        : shipment.absentRetryEnabled;

    await db.execute({
      sql: `UPDATE shipments
            SET tracking_code = ?,
                country_code = ?,
                customer_name = ?,
                customer_email = ?,
                customer_phone = ?,
                address_line1 = ?,
                address_line2 = ?,
                neighborhood = ?,
                city = ?,
                state = ?,
                postal_code = ?,
                shipping_model_id = ?,
                auto_progression = ?,
                partner_handoff_enabled = ?,
                absent_retry_enabled = ?,
                internal_notes = ?,
                updated_at = ?
            WHERE id = ?`,
      args: [
        trackingCode,
        body.countryCode || shipment.countryCode,
        body.customerName ?? shipment.customerName,
        body.customerEmail ?? shipment.customerEmail,
        body.customerPhone !== undefined ? body.customerPhone : shipment.customerPhone,
        body.addressLine1 ?? shipment.addressLine1,
        body.addressLine2 !== undefined ? body.addressLine2 : shipment.addressLine2,
        body.neighborhood ?? shipment.neighborhood,
        body.city ?? shipment.city,
        body.state ?? shipment.state,
        body.postalCode !== undefined ? body.postalCode : shipment.postalCode,
        shippingModelId,
        autoProgression ? 1 : 0,
        partnerHandoffEnabled ? 1 : 0,
        absentRetryEnabled ? 1 : 0,
        body.internalNotes !== undefined ? body.internalNotes : shipment.internalNotes,
        nowIso,
        shipment.id
      ]
    });

    await recomputeShipmentEstimatedDates(shipment.id);

    // Optional: update linked customer product(s) if body.items was sent
    if (Array.isArray(body.items) && body.items.length > 0) {
      await db.execute({
        sql: 'DELETE FROM shipment_items WHERE shipment_id = ?',
        args: [shipment.id]
      });

      for (const rawItem of body.items) {
        const prodId = rawItem.productId ? String(rawItem.productId).trim() : null;
        const catalogProd = prodId ? await getProductById(prodId) : null;
        const finalNameEs =
          (rawItem.productNameEs ? String(rawItem.productNameEs).trim() : '') ||
          catalogProd?.nameEs ||
          'Producto de Pedido Online';
        const finalImg =
          rawItem.productImageUrl !== undefined
            ? String(rawItem.productImageUrl || '').trim() || catalogProd?.imageUrl || null
            : catalogProd?.imageUrl || null;
        const finalVariant =
          rawItem.variantLabel !== undefined
            ? String(rawItem.variantLabel || '').trim() || null
            : null;
        const finalQty = Math.max(1, Number(rawItem.quantity || 1));

        await db.execute({
          sql: `INSERT INTO shipment_items (
            id, shipment_id, product_id, product_name_es_snapshot, product_image_snapshot, variant_label, quantity
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [
            createUuid(),
            shipment.id,
            catalogProd ? catalogProd.id : prodId,
            finalNameEs,
            finalImg,
            finalVariant,
            finalQty
          ]
        });
      }
    }

    const flagsChanged =
      typeof body.autoProgression === 'boolean' ||
      typeof body.partnerHandoffEnabled === 'boolean' ||
      typeof body.absentRetryEnabled === 'boolean' ||
      shippingModelId !== shipment.shippingModelId ||
      body.regenerateSchedule === true;

    if (flagsChanged) {
      if (!autoProgression) {
        await db.execute({
          sql: `UPDATE scheduled_events SET state = 'CANCELLED' WHERE shipment_id = ? AND state = 'PENDING'`,
          args: [shipment.id]
        });
      } else {
        await scheduleHybridAutoEvents(shipment.id);
      }
    }

    const updated = await getShipmentById(shipment.id);
    return NextResponse.json({ ok: true, shipment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar rastreio.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await getDb();
    await db.execute({ sql: 'DELETE FROM shipment_items WHERE shipment_id = ?', args: [id] });
    await db.execute({ sql: 'DELETE FROM tracking_events WHERE shipment_id = ?', args: [id] });
    await db.execute({ sql: 'DELETE FROM scheduled_events WHERE shipment_id = ?', args: [id] });
    await db.execute({ sql: 'DELETE FROM shipments WHERE id = ?', args: [id] });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao excluir rastreio.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export type { ShipmentStatus };
