import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { listAppmaxAccounts } from '@/lib/db/queries';
import { fetchAppmaxMerchantInfo } from '@/lib/appmax/client';
import { AppmaxAccount } from '@/lib/types';

export async function POST() {
  try {
    const db = await getDb();
    let accounts = await listAppmaxAccounts();

    // 1. Query GET /v1/merchant on every account so we know the real official Appmax store ID & name
    await Promise.allSettled(accounts.map((acc) => fetchAppmaxMerchantInfo(acc)));
    accounts = await listAppmaxAccounts();

    // 2. Group accounts by real store identity: (environment + merchantId) OR (environment + clientId)
    const groups = new Map<string, AppmaxAccount[]>();
    for (const acc of accounts) {
      const key = acc.merchantId
        ? `merchant:${acc.environment}:${acc.merchantId}`
        : `client:${acc.environment}:${acc.clientId.trim().toLowerCase()}`;
      const list = groups.get(key) || [];
      list.push(acc);
      groups.set(key, list);
    }

    let removedCount = 0;
    const mergedDetails: string[] = [];

    for (const [, group] of groups) {
      // Sort oldest first or keep the one with custom settings / most recent working token
      const sorted = group.slice().sort((a, b) => {
        const aHasToken = a.accessToken ? 1 : 0;
        const bHasToken = b.accessToken ? 1 : 0;
        if (bHasToken !== aHasToken) return bHasToken - aHasToken;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });

      const keeper = sorted[0];

      // Auto-upgrade label if keeper still says "Appmax Principal" and we know real merchantName
      if (
        keeper.merchantName &&
        (!keeper.accountLabel || keeper.accountLabel === 'Appmax Principal')
      ) {
        const officialLabel = keeper.merchantId
          ? `${keeper.merchantName} (#${keeper.merchantId})`
          : keeper.merchantName;
        await db.execute({
          sql: 'UPDATE appmax_accounts SET account_label = ? WHERE id = ?',
          args: [officialLabel, keeper.id]
        });
      }

      if (sorted.length <= 1) continue;

      const duplicates = sorted.slice(1);
      for (const dup of duplicates) {
        // Re-point any shipments linked to the duplicate account onto the surviving account
        await db.execute({
          sql: 'UPDATE shipments SET appmax_account_id = ? WHERE appmax_account_id = ?',
          args: [keeper.id, dup.id]
        });
        await db.execute({
          sql: 'DELETE FROM appmax_accounts WHERE id = ?',
          args: [dup.id]
        });
        removedCount++;
      }

      const storeTitle = keeper.merchantName
        ? `${keeper.merchantName} (#${keeper.merchantId})`
        : keeper.accountLabel;
      mergedDetails.push(`${storeTitle}: ${duplicates.length} duplicata(s) removida(s)`);
    }

    const remaining = await listAppmaxAccounts();

    return NextResponse.json({
      ok: true,
      removedCount,
      remainingCount: remaining.length,
      mergedDetails,
      accounts: remaining.map((a) => ({
        id: a.id,
        accountLabel: a.accountLabel,
        merchantId: a.merchantId,
        merchantName: a.merchantName
      }))
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao auditar e unificar lojas Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
