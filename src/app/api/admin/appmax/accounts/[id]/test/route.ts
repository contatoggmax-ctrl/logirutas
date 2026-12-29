import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getAppmaxAccountById } from '@/lib/db/queries';
import { testAppmaxConnection } from '@/lib/appmax/client';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const account = await getAppmaxAccountById(id);
    if (!account) {
      return NextResponse.json({ error: 'Conta Appmax não encontrada.' }, { status: 404 });
    }

    const res = await testAppmaxConnection(account);
    if (!res.ok) {
      return NextResponse.json({ error: res.apiMessage, ...res }, { status: 400 });
    }

    if (res.merchantName || res.merchantId) {
      const db = await getDb();
      const shouldAutoRename =
        res.merchantName && (!account.accountLabel || account.accountLabel === 'Appmax Principal');
      const nextLabel = shouldAutoRename
        ? res.merchantId
          ? `${res.merchantName} (#${res.merchantId})`
          : res.merchantName!
        : account.accountLabel;

      await db
        .execute({
          sql: `UPDATE appmax_accounts
                SET account_label = ?,
                    merchant_id = COALESCE(?, merchant_id),
                    merchant_name = COALESCE(?, merchant_name)
                WHERE id = ?`,
          args: [
            nextLabel,
            res.merchantId !== undefined ? String(res.merchantId) : null,
            res.merchantName || null,
            account.id
          ]
        })
        .catch(() => {});
    }

    return NextResponse.json(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao testar conexão Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
