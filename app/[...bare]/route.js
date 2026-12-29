// app/[...bare]/route.js — اگر آدرس مقصد به‌صورت خام زده شود
// (مثلاً /https://site.com یا /site.com) به قالب پُل ریدایرکت می‌شود
import { NextResponse } from 'next/server';
import { isBlockedHost } from '../../lib/bridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HOSTLIKE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?$/i;

export async function GET(req, ctx) {
  const { bare } = await ctx.params;
  const segs = bare.map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  const search = new URL(req.url).search;
  const p = '/' + segs.join('/');

  let loc = null;
  // با اسکیمه: /https://site.com/x یا /https:/site.com/x
  const m = /^\/(https?):\/?\/?(.+)$/i.exec(p);
  if (m) {
    loc = '/p/' + m[1].toLowerCase() + '/' + m[2].replace(/^\/+/, '') + search;
  } else if (segs.length >= 1 && HOSTLIKE.test(segs[0])) {
    // بدون اسکیمه: /site.com/x
    loc = '/p/https/' + segs.join('/') + search;
  }

  if (loc) {
    // مسدودسازی آدرس‌های داخلی (SSRF)
    const t = loc.slice(3); // حذف '/p/'
    const ti = t.indexOf('/');
    const host = (ti >= 0 ? t.slice(0, ti) : t).split(':')[0];
    if (isBlockedHost(host)) loc = null;
  }

  return NextResponse.redirect(new URL(loc || '/', req.url), { status: 302 });
}
