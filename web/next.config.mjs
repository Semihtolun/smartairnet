/** @type {import('next').NextConfig} */
const nextConfig = {
  // firebase-admin sunucu tarafı paketidir; Next'in istemci bundle'ına
  // girmeye çalışmaması için dışarıda bırakılır.
  serverExternalPackages: ["firebase-admin"],
  // Projede ESLint kurulu değil; Vercel'de derleme bu yüzden durmasın.
  // TypeScript hataları ise derlemeyi DURDURUR (bilerek açık bırakıldı).
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
