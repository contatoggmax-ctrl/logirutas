import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getShippingModelById } from '@/lib/db/queries';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await getShippingModelById(id);
    if (!existing) {
      return NextResponse.json({ error: 'Modelo de frete não encontrado.' }, { status: 404 });
    }

    const body = await req.json();
    const db = await getDb();

    await db.execute({
      sql: `UPDATE shipping_models
            SET name_pt = ?,
                name_es = ?,
                badge_es = ?,
                unit = ?,
                min_value = ?,
                max_value = ?,
                is_express = ?,
                partner_handoff_default = ?,
                absent_retry_default = ?,
                auto_rules_json = ?,
                is_active = ?
            WHERE id = ?`,
      args: [
        body.namePt ?? existing.namePt,
        body.nameEs ?? existing.nameEs,
        body.badgeEs !== undefined ? body.badgeEs : existing.badgeEs,
        body.unit ?? existing.unit,
        body.minValue !== undefined ? Number(body.minValue) : existing.minValue,
        body.maxValue !== undefined ? Number(body.maxValue) : existing.maxValue,
        typeof body.isExpress === 'boolean'
          ? body.isExpress
            ? 1
            : 0
          : existing.isExpress
            ? 1
            : 0,
        typeof body.partnerHandoffDefault === 'boolean'
          ? body.partnerHandoffDefault
            ? 1
            : 0
          : existing.partnerHandoffDefault
            ? 1
            : 0,
        typeof body.absentRetryDefault === 'boolean'
          ? body.absentRetryDefault
            ? 1
            : 0
          : existing.absentRetryDefault
            ? 1
            : 0,
        body.autoRules ? JSON.stringify(body.autoRules) : JSON.stringify(existing.autoRules),
        typeof body.isActive === 'boolean'
          ? body.isActive
            ? 1
            : 0
          : existing.isActive
            ? 1
            : 0,
        id
      ]
    });

    const updated = await getShippingModelById(id);
    return NextResponse.json({ ok: true, model: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao atualizar modelo de frete.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await getDb();
    await db.execute({ sql: 'DELETE FROM shipping_models WHERE id = ?', args: [id] });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao remover modelo de frete.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
