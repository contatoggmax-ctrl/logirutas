import { NextRequest, NextResponse } from 'next/server';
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
    return NextResponse.json(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao testar conexão Appmax.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
