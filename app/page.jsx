'use client';

import { useEffect, useRef, useState } from 'react';

const QUICK = [
  ['Google', 'https://www.google.com'],
  ['ویکی‌پدیا', 'https://fa.wikipedia.org'],
  ['DuckDuckGo', 'https://duckduckgo.com'],
  ['GitHub', 'https://github.com'],
  ['Stack Overflow', 'https://stackoverflow.com'],
  ['Reddit', 'https://www.reddit.com'],
];

function toProxyPath(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
    return '/p/' + x.protocol.slice(0, -1) + '/' + x.host + x.pathname + x.search + x.hash;
  } catch { return null; }
}

function fromProxyPath(p) {
  const m = /^\/p\/(https?)\/(.*)$/.exec(p || '');
  return m ? m[1] + '://' + m[2] : null;
}

function normalizeInput(v) {
  v = (v || '').trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) {
    if (/^[\w.-]+\.[a-z]{2,}([/?#:@].*)?$/i.test(v)) v = 'https://' + v;
    else return null;
  }
  try { return new URL(v); } catch { return null; }
}

export default function Home() {
  const [mode, setMode] = useState('home'); // 'home' | 'browse'
  const [urlValue, setUrlValue] = useState('');
  const [barUrl, setBarUrl] = useState('');
  const [frameSrc, setFrameSrc] = useState('');
  const [loading, setLoading] = useState(false);
  const [auth, setAuth] = useState({ locked: false, ok: true, checked: false });
  const [pass, setPass] = useState('');
  const [loginMsg, setLoginMsg] = useState('');
  const [exitIp, setExitIp] = useState('در حال دریافت…');
  const [shake, setShake] = useState(false);
  const frameRef = useRef(null);
  const browserRef = useRef(null);

  useEffect(() => {
    fetch('/api/state').then(r => r.json())
      .then(s => setAuth({ ...s, checked: true }))
      .catch(() => setAuth(a => ({ ...a, checked: true })));
    fetch('/api/exitip').then(r => r.json())
      .then(j => setExitIp(j.ip || 'نامشخص'))
      .catch(() => setExitIp('نامشخص'));
  }, []);

  // همگام‌سازی نوار آدرس با iframe (هم‌مبدأ است)
  useEffect(() => {
    if (mode !== 'browse') return;
    const t = setInterval(() => {
      try {
        const L = frameRef.current?.contentWindow?.location;
        if (L && L.pathname.startsWith('/p/')) {
          const disp = fromProxyPath(L.pathname) + (L.search || '');
          if (disp) setBarUrl(prev => (disp !== prev ? disp : prev));
        }
      } catch { /* cross-origin شد */ }
    }, 700);
    return () => clearInterval(t);
  }, [mode]);

  function openSite(u) {
    const p = toProxyPath(u.href);
    if (!p) return;
    setMode('browse');
    setLoading(true);
    setBarUrl(u.href);
    setFrameSrc(p);
  }

  function submitUrl(e) {
    e.preventDefault(); // همیشه جلوی سابمیت native گرفته می‌شود
    const u = normalizeInput(urlValue);
    if (u) openSite(u);
    else { setShake(true); setTimeout(() => setShake(false), 400); }
  }

  function submitBar(e) {
    e.preventDefault();
    const u = normalizeInput(barUrl);
    if (u) openSite(u);
  }

  function submitLogin(e) {
    e.preventDefault();
    setLoginMsg('');
    fetch('/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: pass }),
    }).then(r => r.json()).then(j => {
      if (j.ok) window.location.reload();
      else setLoginMsg(j.message || 'رمز نادرست است.');
    }).catch(() => setLoginMsg('خطا در ارتباط با سرور.'));
  }

  const needAuth = auth.checked && auth.locked && !auth.ok;

  if (mode === 'browse') {
    return (
      <div className="view browser-view" ref={browserRef}>
        <div className="browser-bar">
          <button title="خانه" onClick={() => { window.location.href = '/'; }}>🏠</button>
          <button title="بازگشت" onClick={() => { try { frameRef.current.contentWindow.history.back(); } catch {} }}>→</button>
          <button title="جلو" onClick={() => { try { frameRef.current.contentWindow.history.forward(); } catch {} }}>←</button>
          <button title="بارگذاری مجدد" onClick={() => { setLoading(true); try { frameRef.current.contentWindow.location.reload(); } catch { setLoading(false); } }}>↻</button>
          <form onSubmit={submitBar} className="bar-form">
            <input
              id="barUrl" dir="ltr" spellCheck="false" autoComplete="off"
              value={barUrl} onChange={e => setBarUrl(e.target.value)}
            />
          </form>
          <button className="wide" title="برو" onClick={submitBar}>برو</button>
          <button title="باز کردن در تب جدید" onClick={() => {
            try {
              const L = frameRef.current.contentWindow.location;
              window.open(L.pathname + L.search, '_blank');
            } catch { window.open(barUrl, '_blank'); }
          }}>↗</button>
          <button title="تمام‌صفحه" onClick={() => {
            if (document.fullscreenElement) document.exitFullscreen();
            else browserRef.current?.requestFullscreen?.();
          }}>⛶</button>
        </div>
        {loading && <div className="progress"><div className="bar" /></div>}
        <iframe
          id="frame" ref={frameRef} src={frameSrc || undefined}
          title="مرور از طریق پُل" referrerPolicy="no-referrer"
          onLoad={() => setLoading(false)}
        />
      </div>
    );
  }

  return (
    <main id="home" className="view">
      <div className="bg-glow bg-glow-1" />
      <div className="bg-glow bg-glow-2" />

      <header className="hero">
        <svg className="logo" viewBox="0 0 64 64" aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.14)" />
          <path d="M8 44 C20 20, 44 20, 56 44" fill="none" stroke="#22d3ee" strokeWidth="4" strokeLinecap="round" />
          <line x1="8" y1="44" x2="56" y2="44" stroke="#818cf8" strokeWidth="4" strokeLinecap="round" />
          <line x1="20" y1="33" x2="20" y2="44" stroke="#818cf8" strokeWidth="3" />
          <line x1="32" y1="28" x2="32" y2="44" stroke="#818cf8" strokeWidth="3" />
          <line x1="44" y1="33" x2="44" y2="44" stroke="#818cf8" strokeWidth="3" />
        </svg>
        <h1>پُل</h1>
        <p className="tagline">
          از روی پُل عبور کن؛ سایت مقصد فقط سرورِ پُل را می‌بیند — <b>نه IP شما را</b>.
        </p>
      </header>

      {!needAuth && (
        <section className="card address-card">
          <form onSubmit={submitUrl} className="address-form" autoComplete="off">
            <input
              dir="ltr" spellCheck="false" autoFocus
              placeholder="example.com  یا  https://site.com"
              value={urlValue} onChange={e => setUrlValue(e.target.value)}
              className={shake ? 'shake' : ''}
            />
            <button type="submit">ورود به سایت</button>
          </form>
          <div className="chips">
            {QUICK.map(([label, href]) => (
              <button key={href} type="button" onClick={() => openSite(new URL(href))}>
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      {needAuth && (
        <section className="card auth-card">
          <h2>🔒 این پُل با رمز محافظت شده است</h2>
          <form onSubmit={submitLogin} className="address-form">
            <input
              type="password" placeholder="رمز عبور" autoComplete="current-password"
              value={pass} onChange={e => setPass(e.target.value)}
            />
            <button type="submit">باز کردن قفل</button>
          </form>
          <p className="login-msg">{loginMsg}</p>
        </section>
      )}

      <section className="cards3">
        <div className="card mini">
          <h3>🌐 IP خروجی</h3>
          <p><code>{exitIp}</code></p>
          <small>سایت‌های مقصد این IP را می‌بینند، نه IP شما را.</small>
        </div>
        <div className="card mini">
          <h3>🍪 نشست و کوکی</h3>
          <p>کوکی‌ها سمت سرورِ پُل نگه‌داری می‌شوند؛ ورود به سایت‌ها (تا حد زیادی) کار می‌کند.</p>
          <small>هر مرورگر یک نشست جداگانه دارد.</small>
        </div>
        <div className="card mini">
          <h3>🎬 استریم و دانلود</h3>
          <p>درخواست‌های <code dir="ltr">Range</code> پاس می‌شوند؛ ویدیو و فایل‌های بزرگ مستقیم استریم می‌شوند.</p>
          <small>فرم‌ها و POST هم پشتیبانی می‌شوند.</small>
        </div>
      </section>

      <section className="card limits">
        <h3>⚠️ محدودیت‌ها را بشناس</h3>
        <ul>
          <li>سایت‌های بسیار سنگین از نظر جاوااسکریپت (اپ‌های SPA) ممکن است کامل کار نکنند.</li>
          <li>اگر سایتی شما را به دامنه‌ی دیگری ریدایرکت کند، آن بخش از قالب پُل خارج می‌شود.</li>
          <li>سایت‌های دارای سیستم ضدربات (مثل Cloudflare) ممکن است IP دیتاسنتر را چالش بگیرند.</li>
          <li>برای پنهان‌ماندن IP، پُل باید روی یک <b>سرور جداگانه</b> (مثل VPS) اجرا شود؛ روی سیستم خودتان IP خودتان دیده می‌شود.</li>
        </ul>
      </section>

      <footer>پُل — وب‌پروکسی full-stack با Next.js · استفاده‌ی مسئولانه بر عهده‌ی شماست</footer>
    </main>
  );
}
