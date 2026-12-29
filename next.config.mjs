/** @type {import('next').NextConfig} */
const nextConfig = {
  // همه‌چیز (UI + API پروکسی) روی یک پورت و هم‌مبدأ سرو می‌شود
  poweredByHeader: false,
  // اسلش انتهایی را با 308 نرمال نکن — مسیرهای /p/ عیناً به هندلر پروکسی برسند
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
