/** @type {import('next').NextConfig} */
const nextConfig = {
  // firebase-admin sunucu tarafı paketidir; Next'in istemci bundle'ına
  // girmeye çalışmaması için dışarıda bırakılır.
  serverExternalPackages: ["firebase-admin"],
};
export default nextConfig;
