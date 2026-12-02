import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getShipmentById } from '@/lib/db/queries';
import { sendRefundStatusEmail } from '@/lib/email/mailer';
import { RefundRequestData } from '@/lib/types';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const shipment = await getShipmentById(id);
    if (!shipment || !shipment.refundData) {
      return NextResponse.json(
        { error: 'Nenhuma solicitação de reembolso encontrada neste pedido.' },
        { status: 404 }
      );
    }

    const body = await req.json();
    const action = body.action === 'APPROVE' ? 'APPROVE' : 'REQUEST_SECURITY_FORM';
    const nowIso = new Date().toISOString();
    const db = await getDb();

    let nextRefund: RefundRequestData;

    if (action === 'APPROVE') {
      nextRefund = {
        ...shipment.refundData,
        status: 'APPROVED',
        updatedAt: nowIso,
        approvedNoteEs:
          body.noteEs && String(body.noteEs).trim()
            ? String(body.noteEs).trim()
            : 'Su reembolso ha sido aprobado. Por favor aguarde entre 24 y 72 horas para que el importe se acredite en la cuenta bancaria informada del titular.'
      };
    } else {
      nextRefund = {
        ...shipment.refundData,
        status: 'SECURITY_FORM_REQUIRED',
        updatedAt: nowIso,
        adminNoteEs:
          body.noteEs && String(body.noteEs).trim()
            ? String(body.noteEs).trim()
            : 'Por protocolo de seguridad bancaria y validación antifraude, requerimos completar el Formulario Complementario de Seguridad para confirmar la titularidad antes de liberar el reembolso.'
      };
    }

    await db.execute({
      sql: `UPDATE shipments SET refund_data_json = ?, updated_at = ? WHERE id = ?`,
      args: [JSON.stringify(nextRefund), nowIso, shipment.id]
    });

    const updated = await getShipmentById(shipment.id);
    if (updated) {
      await sendRefundStatusEmail(updated, new URL(req.url).origin);
    }
    return NextResponse.json({ ok: true, shipment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao processar decisão de reembolso.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
