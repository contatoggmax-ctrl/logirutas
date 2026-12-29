import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { listAppmaxAccounts } from '@/lib/db/queries';
import { fetchAppmaxOrderById } from '@/lib/appmax/client';
import { parseExternalOrderDateToIso } from '@/lib/utils/dates';
import { AppmaxAccount } from '@/lib/types';

function pickStr(...vals: Array<unknown>): string {
  for (const v of vals) {
    if (v !== undefined && v !== null) {
      const s = String(v).trim();
      if (s && s !== 'null' && s !== 'undefined') return s;
    }
  }
  return '';
}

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
      const nestedOrder =
        rawData.order && typeof rawData.order === 'object'
          ? (rawData.order as Record<string, unknown>)
          : {};
      const rawDate = pickStr(
        nestedOrder.created_at,
        rawData.created_at,
        nestedOrder.paid_at,
        rawData.paid_at
      );
      const parsed = parseExternalOrderDateToIso(rawDate);
      if (parsed) {
        return { dateIso: parsed, accountId: acc.id };
      }
    } catch {
      // Try next account
    }
  }
  return null;
}

export async function POST() {
  try {
    const accounts = (await listAppmaxAccounts()).filter((a) => a.isActive);
    if (accounts.length === 0) {
      return NextResponse.json(
        { error: 'Conecte ao menos 1 loja Appmax para consultar as datas reais na API.' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const res = await db.execute(
      `SELECT id, gateway_order_id, appmax_account_id
       FROM shipments
       WHERE gateway_order_id IS NOT NULL
         AND gateway_order_id != ''
         AND order_created_at IS NULL
       ORDER BY created_at DESC
       LIMIT 150`
    );

    const rows = res.rows;
    if (rows.length === 0) {
      return NextResponse.json({
        ok: true,
        checkedCount: 0,
        updatedCount: 0
      });
    }

    let cursor = 0;
    let updatedCount = 0;
    const CONCURRENCY = 3;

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
          updatedCount++;
        }
      }
    });

    await Promise.all(workers);

    return NextResponse.json({
      ok: true,
      checkedCount: rows.length,
      updatedCount
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao sincronizar datas reais dos pedidos.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
