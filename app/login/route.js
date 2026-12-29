// app/login/route.js — ورود با رمز (اختیاری؛ با BRIDGE_PASSWORD فعال می‌شود)
import { NextResponse } from 'next/server';
import { PASSWORD_SET, verifyPassword, AUTH_TOKEN, isBehindHttps } from '../../lib/bridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const loginTries = new Map();
function loginAllowed(ip) {
  const now = Date.now();
  let e = loginTries.get(ip);
  if (!e || now - e.t > 60 * 1000) { e = { n: 0, t: now }; loginTries.set(ip, e); }
  e.n++;
  if (loginTries.size > 5000) loginTries.clear();
  return e.n <= 10;
}

export async function POST(req) {
  if (!PASSWORD_SET) {
    return Response.json({ ok: true, message: 'رمزی تنظیم نشده است.' });
  }
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || req.headers.get('x-real-ip') || 'local';
  if (!loginAllowed(ip)) {
    return Response.json({ ok: false, message: 'تلاش‌های زیاد؛ کمی بعد دوباره امتحان کنید.' }, { status: 429 });
  }

  let pass = '';
  try {
    const j = await req.json();
    pass = String(j.password ?? '');
  } catch {
    pass = String(new URLSearchParams(await req.text()).get('password') || '');
  }

  if (verifyPassword(pass)) {
    const https = isBehindHttps(req);
    const r = NextResponse.json({ ok: true });
    r.cookies.set('bridge_auth', AUTH_TOKEN, {
      httpOnly: true,
      sameSite: https ? 'none' : 'lax',
      secure: https,
      path: '/',
      maxAge: 604800,
    });
    return r;
  }
  await new Promise(r => setTimeout(r, 400)); // کند کردن حملات brute-force
  return Response.json({ ok: false, message: 'رمز عبور نادرست است.' }, { status: 401 });
}
