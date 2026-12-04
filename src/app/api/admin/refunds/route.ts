import { NextRequest, NextResponse } from 'next/server';
import { listShipments } from '@/lib/db/queries';

export async function GET(req: NextRequest) {
  try {
    const shopifyStoreId = req.nextUrl.searchParams.get('shopifyStoreId') || undefined;
    const all = await listShipments({ shopifyStoreId });
    const withRefunds = all
      .filter((s) => Boolean(s.refundData))
      .sort((a, b) => {
        const ta = a.refundData?.updatedAt || a.updatedAt;
        const tb = b.refundData?.updatedAt || b.updatedAt;
        return tb.localeCompare(ta);
      });

    let pendingCount = 0;
    let securityWaitingCount = 0;
    let approvedCount = 0;

    for (const s of withRefunds) {
      const st = s.refundData?.status;
      if (st === 'PENDING_REVIEW' || st === 'PENDING_SECURITY_REVIEW') pendingCount++;
      else if (st === 'SECURITY_FORM_REQUIRED') securityWaitingCount++;
      else if (st === 'APPROVED') approvedCount++;
    }

    return NextResponse.json({
      shipments: withRefunds,
      counts: {
        total: withRefunds.length,
        pendingCount,
        securityWaitingCount,
        approvedCount
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao listar solicitações de reembolso.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
