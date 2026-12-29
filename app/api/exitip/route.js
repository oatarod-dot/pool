// app/api/exitip/route.js — IP خروجی که سایت‌ها می‌بینند
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const cache = { ip: '', at: 0 };

export async function GET() {
  if (cache.ip && Date.now() - cache.at < 10 * 60 * 1000) {
    return Response.json({ ip: cache.ip });
  }
  try {
    const r = await fetch('https://api.ipify.org?format=json', {
      signal: AbortSignal.timeout(4000),
    });
    const j = await r.json();
    if (j && j.ip) {
      cache.ip = j.ip;
      cache.at = Date.now();
      return Response.json({ ip: cache.ip });
    }
  } catch {}
  return Response.json({ ip: cache.ip || '' });
}
