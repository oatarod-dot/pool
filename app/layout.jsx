import './globals.css';

export const metadata = {
  title: 'پُل | مرور وب بدون نمایش IP شما',
  description: 'از روی پُل عبور کن؛ سایت مقصد فقط سرورِ پُل را می‌بیند — نه IP شما را.',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
