import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/auth-edge';

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    path: '/',
    maxAge: 0
  });
  return response;
}
