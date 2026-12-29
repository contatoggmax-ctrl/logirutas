import React from 'react';
import { processDueScheduledEvents } from '@/lib/automation/engine';
import { getPortalSettings } from '@/lib/db/queries';
import { resolvePublicShipmentForTrackingCode } from '@/lib/appmax/sync';
import { maskCustomerName, maskEmail, maskStreetAddress } from '@/lib/utils/privacy';
import { CountryCode, PublicTrackingData } from '@/lib/types';
import { TrackingResultClient } from '@/components/public/TrackingResultClient';
import { PublicSearchForm } from '@/components/public/PublicSearchForm';
import { PublicCorporateShell } from '@/components/public/PublicCorporateShell';

export const dynamic = 'force-dynamic';

function inferCountryFromCodePrefix(code: string): CountryCode {
  if (code.startsWith('CL')) return 'CL';
  if (code.startsWith('CO')) return 'CO';
  if (code.startsWith('MX')) return 'MX';
  return 'AR';
}

export default async function TrackCodePage({
  params
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const cleanCode = decodeURIComponent(code || '').trim().toUpperCase();

  await processDueScheduledEvents();

  const [shipment, settings] = await Promise.all([
    resolvePublicShipmentForTrackingCode(cleanCode),
    getPortalSettings()
  ]);

  if (!shipment) {
    const guessedCountry = inferCountryFromCodePrefix(cleanCode);
    return (
      <PublicCorporateShell
        brandName={settings.brandName || 'LogiRutas'}
        primaryColor={settings.primaryColor || '#0C1726'}
        logoUrl={settings.logoUrl}
        initialCountry={guessedCountry}
        showNewSearchLink={true}
      >
        <main className="flex-1 py-12">
          <div className="max-w-[1080px] mx-auto px-5 sm:px-8">
            <div className="max-w-xl mx-auto bg-white rounded-md border border-slate-200/95 shadow-carrier p-6 sm:p-8 space-y-5">
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-rose-700">
                  Consulta de Trazabilidad · Sin Coincidencia
                </p>
                <h1 className="text-lg sm:text-xl font-bold text-[#0C1726]">
                  No se localizaron registros para la guía{' '}
                  <span className="font-mono">{cleanCode}</span>
                </h1>
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                  Verifique que el código alfanumérico sea exacto y no contenga espacios ni guiones. Si el comercio remitente emitió el despacho recientemente, la lectura óptica en planta central puede tardar algunos minutos en impactar en el sistema.
                </p>
              </div>

              <PublicSearchForm
                initialCode={cleanCode}
                primaryColor={settings.primaryColor}
                countryOverride={guessedCountry}
              />
            </div>
          </div>
        </main>
      </PublicCorporateShell>
    );
  }

  const sm = shipment.shippingModel || {
    nameEs: 'Estándar',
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

  const publicData: PublicTrackingData = {
    trackingCode: shipment.trackingCode,
    countryCode: shipment.countryCode,
    currentStatus: shipment.currentStatus,
    createdAt: shipment.orderCreatedAt || shipment.createdAt,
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
      supportWhatsapp: null,
      supportEmail: null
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

  return <TrackingResultClient data={publicData} />;
}
