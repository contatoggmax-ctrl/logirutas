import React from 'react';
import { processDueScheduledEvents } from '@/lib/automation/engine';
import { getPortalSettings, getShipmentByTrackingCode } from '@/lib/db/queries';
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
    getShipmentByTrackingCode(cleanCode),
    getPortalSettings()
  ]);

  if (!shipment) {
    const guessedCountry = inferCountryFromCodePrefix(cleanCode);
    return (
      <PublicCorporateShell
        brandName={settings.brandName || 'LogiRutas'}
        primaryColor={settings.primaryColor || '#0f172a'}
        logoUrl={settings.logoUrl}
        initialCountry={guessedCountry}
        showNewSearchLink={true}
      >
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="max-w-lg w-full bg-white rounded-lg border border-slate-200 shadow-[0_2px_8px_rgba(15,23,42,0.04)] p-6 sm:p-7 space-y-4">
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-rose-600">
                Guía no localizada
              </p>
              <h1 className="text-lg font-semibold text-slate-900">
                Sin registros operativos para <span className="font-mono">{cleanCode}</span>
              </h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                Verifique que el número de guía esté escrito sin espacios ni guiones. Si su orden fue despachada recientemente, la admisión óptica en planta puede demorar algunos minutos en reflejarse en línea.
              </p>
            </div>

            <PublicSearchForm initialCode={cleanCode} primaryColor={settings.primaryColor} />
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
