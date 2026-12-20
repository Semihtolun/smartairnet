/** @type {import('next').NextConfig} */
const nextConfig = {
  // firebase-admin sunucu tarafı paketidir; Next'in istemci bundle'ına
  // girmeye çalışmaması için dışarıda bırakılır.
  serverExternalPackages: ["firebase-admin"],
  // Paylaşım görselinin yazı tipleri çalışma anında dosyadan okunur
  // (lib/ilGorseli.tsx); Vercel'e gönderilen pakete girsinler.
  outputFileTracingIncludes: { "/api/il-gorseli/**": ["./assets/fonts/*.ttf"] },
  // Projede ESLint kurulu değil; Vercel'de derleme bu yüzden durmasın.
  // TypeScript hataları ise derlemeyi DURDURUR (bilerek açık bırakıldı).
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
