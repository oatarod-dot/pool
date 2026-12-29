// lib/bridge.js — موتور پُل برای Next.js (App Router / Node runtime)
// مرورگر شما ← سرور پُل ← سایت مقصد (مقصد فقط IP سرور پُل را می‌بیند)
import net from 'node:net';
import dns from 'node:dns/promises';
import crypto from 'node:crypto';

/* ---------------- تنظیمات ---------------- */
export const PASSWORD = process.env.BRIDGE_PASSWORD || '';
export const PASSWORD_SET = PASSWORD.length > 0;
const BLOCK_PRIVATE = process.env.BLOCK_PRIVATE !== '0';
const UA_OVERRIDE = process.env.USER_AGENT || '';

const SECRET = crypto.randomBytes(16).toString('hex');
export const AUTH_TOKEN = PASSWORD_SET
  ? crypto.createHmac('sha256', SECRET).update(PASSWORD).digest('hex')
  : '';

export function verifyPassword(pass) {
  return PASSWORD_SET && String(pass || '') === PASSWORD;
}

/* ---------------- وضعیت نشست‌ها ---------------- */
const jars = new Map(); // sid → { m: Map(host → Map(name → value)), t }

export function getJar(sid) {
  let j = jars.get(sid);
  if (!j) { j = { m: new Map(), t: 0 }; jars.set(sid, j); }
  j.t = Date.now();
  if (jars.size > 3000) {
    const cutoff = Date.now() - 3600e3;
    for (const [k, v] of jars) {
      if (v.t < cutoff) jars.delete(k);
      if (jars.size <= 1500) break;
    }
  }
  return j.m;
}

export function makeSid(cookieHeader) {
  const c = parseCookies(cookieHeader);
  if (c.bridge_sid && /^[a-f0-9]{16,64}$/.test(c.bridge_sid)) return c.bridge_sid;
  return crypto.randomBytes(12).toString('hex');
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/* ---------------- محافظت SSRF ---------------- */
function isPrivateIPv4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(n => Number.isNaN(n))) return false;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 ||
         (a === 172 && b >= 16 && b <= 31) ||
         (a === 192 && b === 168) ||
         (a === 169 && b === 254) ||
         (a === 100 && b >= 64 && b <= 127);
}
function isPrivateIP(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  const low = String(ip).toLowerCase();
  if (low === '::1' || low === '::') return true;
  if (/^f[cd]/.test(low)) return true;
  if (low.startsWith('::ffff:')) return isPrivateIPv4(low.slice(7));
  return false;
}

/** فقط بررسی IP-literal و localhost؛ DNS در assertPublicHost چک می‌شود */
export function isBlockedHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (net.isIP(h)) return isPrivateIP(h);
  return false;
}

export async function assertPublicHost(hostname) {
  if (!BLOCK_PRIVATE) return;
  if (net.isIP(hostname)) {
    if (isPrivateIP(hostname)) throw new Error('PRIVATE');
    return;
  }
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (records.some(r => isPrivateIP(r.address))) throw new Error('PRIVATE');
  } catch (e) {
    if (e.message === 'PRIVATE') throw e;
    throw new Error('DNS_FAIL');
  }
}

/* ---------------- بازنویسی آدرس‌ها ---------------- */
const SKIP_SCHEME_RE = /^(#|data:|javascript:|mailto:|tel:|sms:|blob:|about:|ftp:|ws:|wss:)/i;

export function toProxyPath(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return urlStr;
    return '/p/' + u.protocol.slice(0, -1) + '/' + u.host + u.pathname + u.search + u.hash;
  } catch { return urlStr; }
}

function rewriteAttrValue(v, base) {
  if (v == null) return v;
  const t = String(v).trim();
  if (!t || SKIP_SCHEME_RE.test(t) || t.startsWith('/p/')) return v;
  try {
    const abs = new URL(t, base);
    if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return v;
    return toProxyPath(abs.href);
  } catch { return v; }
}

function rewriteCss(css, base) {
  return String(css)
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi,
      (m, q, u) => 'url("' + rewriteAttrValue(u, base).replace(/"/g, '%22') + '")')
    .replace(/@import\s+(['"])([^'"]+)\1/gi,
      (m, q, u) => '@import "' + rewriteAttrValue(u, base).replace(/"/g, '%22') + '"');
}

export function rewriteHtml(html, targetHref) {
  let out = String(html);

  const attrRe = /(\s(?:href|src|action|poster|formaction|data-src|data-href|data-url|background)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  out = out.replace(attrRe, (all, pre, v1, v2, v3) => {
    const v = v1 !== undefined ? v1 : (v2 !== undefined ? v2 : v3);
    if (v === undefined) return all;
    return pre + '"' + rewriteAttrValue(v, targetHref).replace(/"/g, '&quot;') + '"';
  });

  const srcsetRe = /(\s(?:srcset|data-srcset)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  out = out.replace(srcsetRe, (all, pre, v1, v2, v3) => {
    const v = v1 !== undefined ? v1 : (v2 !== undefined ? v2 : v3);
    if (v === undefined) return all;
    const rewritten = v.split(',').map(part => {
      const t = part.trim().split(/\s+/);
      if (t[0]) t[0] = rewriteAttrValue(t[0], targetHref);
      return t.join(' ');
    }).join(', ');
    return pre + '"' + rewritten.replace(/"/g, '&quot;') + '"';
  });

  out = out.replace(/(<base[^>]*\shref\s*=\s*)(["'])([^"']*)\2/gi,
    (all, pre, q, v) => pre + q + rewriteAttrValue(v, targetHref).replace(/"/g, '&quot;') + q);

  out = out.replace(/(<meta[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["'])([^"']*)/gi,
    (all, pre, val) => pre + val.replace(/(url\s*=\s*)(\S+)/i,
      (m2, p, u) => p + rewriteAttrValue(u.replace(/^['"]|['"],?$/g, ''), targetHref)));

  out = out.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi,
    (a, o, css, c) => o + rewriteCss(css, targetHref) + c);
  out = out.replace(/(\sstyle\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (a, pre, v1, v2, v3) => {
    const v = v1 !== undefined ? v1 : (v2 !== undefined ? v2 : v3);
    if (v === undefined) return a;
    return pre + '"' + rewriteCss(v, targetHref).replace(/"/g, '&quot;') + '"';
  });

  return out;
}

/* ---------------- کوکی‌ها ---------------- */
function saveCookies(jar, host, setCookies) {
  if (!setCookies || !setCookies.length) return;
  let hostJar = jar.get(host);
  for (const line of setCookies) {
    const first = String(line).split(';')[0];
    const i = first.indexOf('=');
    if (i < 1) continue;
    const name = first.slice(0, i).trim();
    const value = first.slice(i + 1).trim();
    if (!name) continue;
    let del = false;
    const mMax = /max-age\s*=\s*(-?\d+)/i.exec(line);
    if (mMax && parseInt(mMax[1], 10) <= 0) del = true;
    const mExp = /expires\s*=\s*([^;]+)/i.exec(line);
    if (mExp) { const t = Date.parse(mExp[1]); if (!Number.isNaN(t) && t < Date.now()) del = true; }
    if (!hostJar) { hostJar = new Map(); jar.set(host, hostJar); }
    if (del || value === '') hostJar.delete(name);
    else hostJar.set(name, value);
  }
}

/* ---------------- هدرهای ارسالی به مقصد ---------------- */
function buildUpstreamHeaders(reqHeaders, target, jar) {
  const h = {};
  const ua = reqHeaders.get('user-agent');
  h['user-agent'] = UA_OVERRIDE || ua ||
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  const accept = reqHeaders.get('accept');
  if (accept) h['accept'] = accept;
  const lang = reqHeaders.get('accept-language');
  if (lang) h['accept-language'] = lang;
  h['accept-encoding'] = 'gzip, deflate';
  const range = reqHeaders.get('range');
  if (range) h['range'] = range;
  const ct = reqHeaders.get('content-type');
  if (ct) h['content-type'] = ct;
  const inm = reqHeaders.get('if-none-match');
  if (inm) h['if-none-match'] = inm;
  const ims = reqHeaders.get('if-modified-since');
  if (ims) h['if-modified-since'] = ims;
  h['referer'] = target.origin + '/';
  const hostJar = jar.get(target.hostname);
  if (hostJar && hostJar.size) {
    h['cookie'] = [...hostJar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  return h;
}

/* ---------------- صفحه‌ی خطا ---------------- */
export function errResponse(code, msg) {
  const body = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>پُل — خطا</title>
<style>body{font-family:Tahoma,Vazirmatn,sans-serif;background:#0b1020;color:#e8ecf5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}
.box{background:#141b31;padding:2.2rem 2.6rem;border-radius:16px;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.4);max-width:420px}
h1{font-size:3rem;margin:0 0 .6rem;color:#22d3ee} a{color:#818cf8;text-decoration:none}</style></head>
<body><div class="box"><h1>${code}</h1><p>${msg}</p><a href="/">← بازگشت به پُل</a></div></body></html>`;
  return new Response(body, {
    status: code,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/* ---------------- هسته‌ی پروکسی ---------------- */
const STRIP_RES = new Set([
  'connection', 'keep-alive', 'transfer-encoding', 'upgrade',
  'proxy-authenticate', 'proxy-authorization', 'te', 'trailer',
  'strict-transport-security',
  'content-security-policy', 'content-security-policy-report-only',
  'x-frame-options',
  'cross-origin-opener-policy', 'cross-origin-embedder-policy', 'cross-origin-resource-policy',
  'permissions-policy',
  'set-cookie', 'location',
  'access-control-allow-origin', 'access-control-allow-credentials',
  'access-control-allow-headers', 'access-control-allow-methods',
  'content-encoding', 'content-length',
]);

export function isBehindHttps(req) {
  return String(req.headers.get('x-forwarded-proto') || '').toLowerCase().includes('https');
}

export function checkAuth(req) {
  if (!PASSWORD_SET) return true;
  const c = parseCookies(req.headers.get('cookie'));
  return c.bridge_auth === AUTH_TOKEN;
}

async function buildClientResponse(req, upstream, current, sid, behindHttps) {
  const status = upstream.status;
  const ctRaw = upstream.headers.get('content-type') || '';
  const ct = ctRaw.toLowerCase();
  const isText = /text\/html|text\/css|application\/xhtml|text\/plain/.test(ct);
  const isHead = req.method === 'HEAD';

  const out = new Headers();
  upstream.headers.forEach((v, k) => {
    if (!STRIP_RES.has(k.toLowerCase())) out.set(k, v);
  });
  out.append('set-cookie',
    `bridge_sid=${sid}; Path=/; HttpOnly; SameSite=${behindHttps ? 'None; Secure' : 'Lax'}`);

  if (isText && !isHead) {
    const buf = await upstream.arrayBuffer();
    const mCs = /charset=([\w-]+)/i.exec(ctRaw);
    let cs = (mCs && mCs[1].toLowerCase()) || 'utf-8';
    let text;
    try { text = new TextDecoder(cs).decode(buf); }
    catch { text = new TextDecoder('utf-8').decode(buf); cs = 'utf-8'; }
    if (ct.includes('html') || ct.includes('xhtml')) text = rewriteHtml(text, current.href);
    else if (ct.includes('css')) text = rewriteCss(text, current.href);
    out.set('content-type',
      ctRaw.replace(/charset=[\w-]+/i, '').trim().replace(/;\s*$/, '') + '; charset=utf-8');
    return new Response(Buffer.from(text, 'utf8'), { status, headers: out });
  }
  if (isHead) {
    try { upstream.body?.cancel(); } catch {}
    return new Response(null, { status, headers: out });
  }
  return new Response(upstream.body, { status, headers: out });
}

export async function proxyRequest(webReq, targetHref, sid) {
  const jar = getJar(sid);
  const behindHttps = isBehindHttps(webReq);
  let method = webReq.method;
  let body = null;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    body = await webReq.arrayBuffer();
  }

  let current = new URL(targetHref);
  for (let hop = 0; hop < 6; hop++) {
    try {
      await assertPublicHost(current.hostname);
    } catch (e) {
      if (e.message === 'PRIVATE') return errResponse(403, 'دسترسی به آدرس‌های داخلی/خصوصی از طریق پُل مجاز نیست.');
      return errResponse(502, 'میزبان مقصد پیدا نشد.');
    }

    const headers = buildUpstreamHeaders(webReq.headers, current, jar);
    let upstream;
    try {
      upstream = await fetch(current, {
        method,
        headers,
        body: body && body.byteLength ? Buffer.from(body) : undefined,
        redirect: 'manual',
      });
    } catch (e) {
      return errResponse(504, 'سایت مقصد پاسخ نداد (تایم‌اوت یا خطای شبکه).');
    }

    const setCookies = upstream.headers.getSetCookie ? upstream.headers.getSetCookie() : [];
    saveCookies(jar, current.hostname, setCookies);

    const status = upstream.status;
    const loc = upstream.headers.get('location');
    if (status >= 300 && status < 400 && loc) {
      let next;
      try { next = new URL(loc, current); }
      catch { return errResponse(502, 'ریدایرکت نامعتبر از سایت مقصد.'); }
      if (next.protocol !== 'http:' && next.protocol !== 'https:') {
        return errResponse(502, 'ریدایرکت نامعتبر از سایت مقصد.');
      }
      if ((status === 301 || status === 302 || status === 303) && method === 'POST') {
        method = 'GET'; body = null;
      }
      current = next;
      continue;
    }
    return await buildClientResponse(webReq, upstream, current, sid, behindHttps);
  }
  return errResponse(502, 'تعداد ریدایرکت‌ها بیش از حد است.');
}
