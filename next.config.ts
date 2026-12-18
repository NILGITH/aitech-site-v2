import type { NextConfig } from "next";

const securityHeaders = [
  // Les navigateurs n'utilisent plus que le HTTPS pour ce domaine pendant deux ans.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Interdit l'intégration du site dans une autre page, les formulaires vers d'autres sites et les objets embarqués.
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
];

// Même politique, sans « object-src 'none' » : sinon la visionneuse PDF du navigateur est bloquée (aperçu des courriers).
const pdfHeaders = securityHeaders.map((h) => (h.key === "Content-Security-Policy" ? { key: h.key, value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'" } : h));

const nextConfig: NextConfig = {
  // Image Docker / VPS : `BUILD_STANDALONE=1 npm run build` produit un serveur autonome (.next/standalone). Sans effet sur Vercel.
  ...(process.env.BUILD_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // Modèle de cache classique : les pages publiques se régénèrent toutes les 60 s (export `revalidate`).
  cacheComponents: false,
  poweredByHeader: false,
  serverExternalPackages: ["imapflow", "mailparser"],
  // Dépôt de documents (cahier des charges, e-mail .eml) analysés par l'IA : 4 Mo, la limite de Vercel pour une requête est de 4,5 Mo.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [
      { source: "/((?!api/courriers/).*)", headers: securityHeaders },
      { source: "/api/courriers/:path*", headers: pdfHeaders },
      { source: "/images/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }] },
    ];
  },
};

export default nextConfig;
