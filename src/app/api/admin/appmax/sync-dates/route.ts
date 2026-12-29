import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { listAppmaxAccounts } from '@/lib/db/queries';
import { fetchAppmaxOrderById } from '@/lib/appmax/client';
import { extractAppmaxOrderCreatedIso } from '@/lib/appmax/sync';
import { ensureShipmentHasActiveMovement } from '@/lib/automation/engine';
import { AppmaxAccount } from '@/lib/types';

async function resolveOrderDateAcrossAccounts(
  accounts: AppmaxAccount[],
  orderId: string,
  preferredAccountId?: string | null
): Promise<{ dateIso: string; accountId: string } | null> {
  const ordered = preferredAccountId
    ? [
        ...accounts.filter((a) => a.id === preferredAccountId),
        ...accounts.filter((a) => a.id !== preferredAccountId)
      ]
    : accounts;

  for (const acc of ordered) {
    try {
      const rawData = await fetchAppmaxOrderById(acc, orderId);
      const parsed = extractAppmaxOrderCreatedIso(rawData);
      if (parsed) {
        return { dateIso: parsed, accountId: acc.id };
      }
    } catch {
      // Try next account
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const accounts = (await listAppmaxAccounts()).filter((a) => a.isActive);
    if (accounts.length === 0) {
      return NextResponse.json(
        { error: 'Conecte ao menos 1 loja Appmax para consultar as datas reais na API.' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const excludeIds: string[] = Array.isArray(body.excludeIds)
      ? body.excludeIds
          .map((x: unknown) => String(x || '').trim())
          .filter(Boolean)
          .slice(0, 500)
      : [];
    const forceAll = body.forceAll === true;

    const db = await getDb();

    const clauses: string[] = [
      'gateway_order_id IS NOT NULL',
      "gateway_order_id != ''"
    ];
    const args: string[] = [];

    if (!forceAll) {
      clauses.push('order_created_at IS NULL');
    }
    if (excludeIds.length > 0) {
      const placeholders = excludeIds.map(() => '?').join(', ');
      clauses.push(`id NOT IN (${placeholders})`);
      args.push(...excludeIds);
    }

    const batchLimit = forceAll ? 80 : 30;
    const res = await db.execute({
      sql: `SELECT id, gateway_order_id, appmax_account_id
            FROM shipments
            WHERE ${clauses.join(' AND ')}
            ORDER BY created_at DESC
            LIMIT ${batchLimit + 1}`,
      args
    });

    const hasMore = res.rows.length > batchLimit;
    const rows = res.rows.slice(0, batchLimit);

    if (rows.length === 0) {
      return NextResponse.json({
        ok: true,
        checkedCount: 0,
        updatedCount: 0,
        checkedIds: [],
        hasMore: false
      });
    }

    let cursor = 0;
    let updatedCount = 0;
    const checkedIds: string[] = rows.map((r) => String(r.id));
    const CONCURRENCY = 4;

    const workers = Array.from({ length: Math.min(CONCURRENCY, rows.length) }, async () => {
      while (cursor < rows.length) {
        const idx = cursor++;
        const r = rows[idx];
        const shipId = String(r.id);
        const orderId = String(r.gateway_order_id).trim();
        const prefAcc = r.appmax_account_id ? String(r.appmax_account_id) : null;

        const found = await resolveOrderDateAcrossAccounts(accounts, orderId, prefAcc);
        if (found) {
          await db.execute({
            sql: `UPDATE shipments
                  SET order_created_at = ?,
                      appmax_account_id = COALESCE(appmax_account_id, ?)
                  WHERE id = ?`,
            args: [found.dateIso, found.accountId, shipId]
          });
          await ensureShipmentHasActiveMovement(shipId).catch(() => {});
          updatedCount++;
        } else {
          await ensureShipmentHasActiveMovement(shipId).catch(() => {});
        }
      }
    });

    await Promise.all(workers);

    return NextResponse.json({
      ok: true,
      checkedCount: rows.length,
      updatedCount,
      checkedIds,
      hasMore
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao sincronizar datas reais dos pedidos na Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
