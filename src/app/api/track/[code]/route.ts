import { NextRequest, NextResponse } from 'next/server';
import { processDueScheduledEvents } from '@/lib/automation/engine';
import { getPortalSettings, getShipmentByTrackingCode } from '@/lib/db/queries';
import { maskCustomerName, maskEmail, maskStreetAddress } from '@/lib/utils/privacy';
import { PublicTrackingData } from '@/lib/types';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const cleanCode = decodeURIComponent(code || '').trim().toUpperCase();
    if (!cleanCode) {
      return NextResponse.json({ error: 'Código de seguimiento inválido.' }, { status: 400 });
    }

    // Evaluate due scheduled hybrid events first (Serverless-friendly lazy evaluation)
    await processDueScheduledEvents();

    const shipment = await getShipmentByTrackingCode(cleanCode);
    const settings = await getPortalSettings();

    if (!shipment) {
      return NextResponse.json(
        {
          error: 'No encontramos ningún envío asociado a este código. Verifica que esté bien escrito.',
          portal: {
            brandName: settings.brandName,
            brandSubtitleEs: settings.brandSubtitleEs,
            primaryColor: settings.primaryColor,
            logoUrl: settings.logoUrl,
            supportWhatsapp: settings.supportWhatsapp,
            supportEmail: settings.supportEmail
          }
        },
        { status: 404 }
      );
    }

    const sm = shipment.shippingModel || {
      nameEs: 'Envío Estándar',
      badgeEs: null,
      isExpress: false,
      unit: 'business_days' as const,
      minValue: 3,
      maxValue: 6
    };

    const hasPartnerEvent = (shipment.events || []).some(
      (e) => e.statusCode === 'PARTNER_CARRIER_TRANSFER'
    );
    const hasRetryEvent = (shipment.events || []).some(
      (e) => e.statusCode === 'DELIVERY_ATTEMPT_FAILED'
    );

    const payload: PublicTrackingData = {
      trackingCode: shipment.trackingCode,
      countryCode: shipment.countryCode,
      currentStatus: shipment.currentStatus,
      createdAt: shipment.createdAt,
      deliveredAt: shipment.deliveredAt,
      estimatedMin: shipment.estimatedMin,
      estimatedMax: shipment.estimatedMax,
      contingencies: {
        partnerHandoffActive: shipment.partnerHandoffEnabled || hasPartnerEvent,
        absentRetryActive: shipment.absentRetryEnabled || hasRetryEvent,
        nextAttemptAt: shipment.nextAttemptAt,
        attemptCount: shipment.attemptCount
      },
      shippingModel: {
        nameEs: sm.nameEs,
        badgeEs: sm.badgeEs,
        isExpress: sm.isExpress,
        unit: sm.unit,
        minValue: sm.minValue,
        maxValue: sm.maxValue
      },
      recipient: {
        maskedName: maskCustomerName(shipment.customerName),
        maskedEmail: maskEmail(shipment.customerEmail),
        maskedAddress: maskStreetAddress(shipment.addressLine1),
        neighborhood: shipment.neighborhood,
        city: shipment.city,
        state: shipment.state,
        postalCode: shipment.postalCode
      },
      items: (shipment.items || []).map((item) => ({
        id: item.id,
        nameEs: item.productNameEsSnapshot,
        imageUrl: item.productImageSnapshot,
        variantLabel: item.variantLabel,
        quantity: item.quantity
      })),
      events: (shipment.events || []).map((ev) => ({
        id: ev.id,
        statusCode: ev.statusCode,
        titleEs: ev.titleEs,
        descriptionEs: ev.descriptionEs,
        locationLabel: ev.locationLabel,
        occurredAt: ev.occurredAt
      })),
      portal: {
        brandName: settings.brandName,
        brandSubtitleEs: settings.brandSubtitleEs,
        primaryColor: settings.primaryColor,
        logoUrl: settings.logoUrl,
        supportWhatsapp: settings.supportWhatsapp,
        supportEmail: settings.supportEmail
      },
      refund: shipment.refundData
        ? {
            protocolCode: shipment.refundData.protocolCode,
            status: shipment.refundData.status,
            requestedAt: shipment.refundData.requestedAt,
            updatedAt: shipment.refundData.updatedAt,
            adminNoteEs: shipment.refundData.adminNoteEs,
            approvedNoteEs: shipment.refundData.approvedNoteEs
          }
        : null
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
