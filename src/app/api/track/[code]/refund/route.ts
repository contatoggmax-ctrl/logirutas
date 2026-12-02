import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getShipmentById, getShipmentByTrackingCode } from '@/lib/db/queries';
import { sendRefundStatusEmail } from '@/lib/email/mailer';
import { RefundRequestData } from '@/lib/types';

function generateProtocolCode(countryCode: string): string {
  const digits = Math.floor(100000 + Math.random() * 900000);
  return `RMB-${countryCode}-${digits}`;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const cleanCode = decodeURIComponent(code || '').trim().toUpperCase();
    const shipment = await getShipmentByTrackingCode(cleanCode);

    if (!shipment) {
      return NextResponse.json(
        { error: 'Guía no localizada para procesar solicitud.' },
        { status: 404 }
      );
    }

    const body = await req.json();
    const formType = body.formType === 'SECURITY' ? 'SECURITY' : 'PRIMARY';
    const rawValues = body.values && typeof body.values === 'object' ? body.values : {};

    const cleanedValues: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawValues)) {
      cleanedValues[k] = String(v ?? '').trim();
    }

    const nowIso = new Date().toISOString();
    const db = await getDb();

    let updatedRefund: RefundRequestData;

    if (formType === 'SECURITY' && shipment.refundData) {
      updatedRefund = {
        ...shipment.refundData,
        status: 'APPROVED',
        updatedAt: nowIso,
        securityForm: cleanedValues,
        approvedNoteEs:
          'Su verificación de seguridad fue validada correctamente y su reembolso ha sido aprobado. Por favor aguarde entre 24 y 72 horas para que el monto se refleje en la cuenta bancaria informada.'
      };
    } else {
      updatedRefund = {
        protocolCode: shipment.refundData?.protocolCode || generateProtocolCode(shipment.countryCode),
        status: 'PENDING_REVIEW',
        requestedAt: shipment.refundData?.requestedAt || nowIso,
        updatedAt: nowIso,
        countryCode: shipment.countryCode,
        primaryForm: cleanedValues,
        securityForm: null,
        adminNoteEs: null,
        approvedNoteEs: null
      };
    }

    await db.execute({
      sql: `UPDATE shipments SET refund_data_json = ?, updated_at = ? WHERE id = ?`,
      args: [JSON.stringify(updatedRefund), nowIso, shipment.id]
    });

    const refreshed = await getShipmentById(shipment.id);
    if (refreshed) {
      await sendRefundStatusEmail(refreshed, new URL(req.url).origin);
    }

    return NextResponse.json({
      ok: true,
      refund: {
        protocolCode: updatedRefund.protocolCode,
        status: updatedRefund.status,
        requestedAt: updatedRefund.requestedAt,
        updatedAt: updatedRefund.updatedAt,
        adminNoteEs: updatedRefund.adminNoteEs,
        approvedNoteEs: updatedRefund.approvedNoteEs
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error al registrar formulario';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
