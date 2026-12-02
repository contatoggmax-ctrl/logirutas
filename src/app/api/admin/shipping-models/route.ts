import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { createUuid, getShippingModelById, listShippingModels } from '@/lib/db/queries';

export async function GET() {
  const models = await listShippingModels(false);
  return NextResponse.json({ models });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const namePt = String(body.namePt || '').trim();
    const nameEs = String(body.nameEs || '').trim();
    if (!namePt || !nameEs) {
      return NextResponse.json(
        { error: 'Informe o nome em Português (Admin) e em Espanhol (Cliente).' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const id = createUuid();
    const unit = ['hours', 'business_days', 'calendar_days'].includes(body.unit)
      ? body.unit
      : 'business_days';
    const minValue = Math.max(1, Number(body.minValue || 1));
    const maxValue = Math.max(minValue, Number(body.maxValue || minValue));
    const isExpress = body.isExpress ? 1 : 0;
    const partnerHandoffDefault = body.partnerHandoffDefault ? 1 : 0;
    const absentRetryDefault = body.absentRetryDefault ? 1 : 0;
    const autoRules = Array.isArray(body.autoRules) ? body.autoRules : [];

    await db.execute({
      sql: `INSERT INTO shipping_models (
        id, name_pt, name_es, badge_es, unit, min_value, max_value,
        is_express, partner_handoff_default, absent_retry_default, auto_rules_json, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 99)`,
      args: [
        id,
        namePt,
        nameEs,
        body.badgeEs ? String(body.badgeEs).trim() : null,
        unit,
        minValue,
        maxValue,
        isExpress,
        partnerHandoffDefault,
        absentRetryDefault,
        JSON.stringify(autoRules)
      ]
    });

    const created = await getShippingModelById(id);
    return NextResponse.json({ ok: true, model: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao criar modelo de frete.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
