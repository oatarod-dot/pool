// app/p/[...path]/route.js — مسیر اصلی پروکسی: /p/<scheme>/<host>/<path>?<query>
import { proxyRequest, makeSid, checkAuth, errResponse } from '../../../lib/bridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(req, ctx) {
  if (!checkAuth(req)) {
    return errResponse(401, 'این پُل با رمز محافظت می‌شود. از صفحه‌ی اصلی وارد شوید.');
  }
  const { path: segs } = await ctx.params;
  if (!Array.isArray(segs) || segs.length < 2) {
    return errResponse(400, 'آدرس واردشده معتبر نیست.');
  }
  const decoded = segs.map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  const scheme = decoded[0].toLowerCase();
  if (scheme !== 'http' && scheme !== 'https') {
    return errResponse(400, 'آدرس واردشده معتبر نیست.');
  }
  const search = new URL(req.url).search;
  let target;
  try {
    target = new URL(scheme + '://' + decoded.slice(1).join('/') + search);
  } catch {
    return errResponse(400, 'آدرس واردشده معتبر نیست.');
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return errResponse(400, 'آدرس واردشده معتبر نیست.');
  }
  const sid = makeSid(req.headers.get('cookie'));
  return proxyRequest(req, target.href, sid);
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
