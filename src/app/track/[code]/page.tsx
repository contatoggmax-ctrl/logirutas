import React from 'react';
import Link from 'next/link';
import { Box, ArrowLeft } from 'lucide-react';
import { processDueScheduledEvents } from '@/lib/automation/engine';
import { getPortalSettings, getShipmentByTrackingCode } from '@/lib/db/queries';
import { maskCustomerName, maskEmail, maskStreetAddress } from '@/lib/utils/privacy';
import { PublicTrackingData } from '@/lib/types';
import { TrackingResultClient } from '@/components/public/TrackingResultClient';
import { PublicSearchForm } from '@/components/public/PublicSearchForm';

export const dynamic = 'force-dynamic';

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
    return (
      <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.brandName}
                  className="h-9 sm:h-10 w-auto max-w-[200px] object-contain drop-shadow-[0_1px_1px_rgba(15,23,42,0.14)]"
                />
              ) : (
                <>
                  <div
                    style={{ backgroundColor: settings.primaryColor || '#0f172a' }}
                    className="w-6 h-6 rounded flex items-center justify-center text-white"
                  >
                    <Box className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-semibold text-sm">{settings.brandName}</span>
                </>
              )}
            </Link>
            <Link href="/" className="text-xs text-slate-500 hover:text-slate-900 flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              Inicio
            </Link>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="max-w-lg w-full bg-white rounded-lg border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 sm:p-7 space-y-4">
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-rose-600">
                Guía no localizada
              </p>
              <h1 className="text-lg font-semibold text-slate-900">
                Sin registros para <span className="font-mono">{cleanCode}</span>
              </h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                Verifique que el número de guía sea correcto. Si su orden fue despachada recientemente, la información puede demorar algunos minutos en reflejarse en el sistema.
              </p>
            </div>

            <PublicSearchForm initialCode={cleanCode} primaryColor={settings.primaryColor} />
          </div>
        </main>
      </div>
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

  return <TrackingResultClient data={publicData} />;
}
