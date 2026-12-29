import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { verifyPassword } from '@/lib/auth';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth-edge';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const identifier = String(body.username || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Informe usuário e senha.' }, { status: 400 });
    }

    const db = await getDb();
    const res = await db.execute({
      sql: 'SELECT * FROM admins WHERE LOWER(email) = ? LIMIT 1',
      args: [identifier]
    });

    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Credenciais inválidas.' }, { status: 401 });
    }

    const admin = res.rows[0];
    const ok = verifyPassword(password, String(admin.password_hash));
    if (!ok) {
      return NextResponse.json({ error: 'Credenciais inválidas.' }, { status: 401 });
    }

    const token = await signSessionToken({
      sub: String(admin.id),
      email: String(admin.email),
      name: String(admin.name)
    });

    const response = NextResponse.json({
      ok: true,
      admin: {
        id: String(admin.id),
        name: String(admin.name),
        email: String(admin.email)
      }
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7
    });

    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao realizar login.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
