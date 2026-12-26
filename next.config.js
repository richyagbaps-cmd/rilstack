const everywhere = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];
const dev = process.env.NODE_ENV === "development";
const publicPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// The picture reader runs in the visitor's own browser and needs WebAssembly. Only its own files may use it.
const readerPolicy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Rick Books, the offline copy, is built beside the website. The website's host takes at most 4.5 MB at once.
  ...(process.env.RICK_OFFLINE && { distDir: ".next-offline" }),
  experimental: process.env.RICK_OFFLINE
    ? { serverActions: { bodySizeLimit: "11mb" }, proxyClientMaxBodySize: "11mb" }
    : { serverActions: { bodySizeLimit: "4.5mb" } },
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  serverExternalPackages: ["pg", "@electric-sql/pglite", "unpdf", "read-excel-file", "pdfkit"],
  // Letters and the logo for the PDFs are read from disk, so they have to travel with that page.
  outputFileTracingIncludes: { "/staff/pdf": ["./assets/*", "./public/images/rick-investments-logo.png"] },
  // The book's short link, as first given out.
  redirects: async () => [{ source: "/eclipseofthech", destination: "/eclipseofthechi", permanent: true }],
  headers: async () => [
    { source: "/:path*", headers: everywhere },
    // Staff pages get a stricter policy from src/proxy.ts.
    {
      source: "/((?!staff).*)",
      headers: [{ key: "Content-Security-Policy", value: publicPolicy }],
    },
    { source: "/ocr/:path*", headers: [{ key: "Content-Security-Policy", value: readerPolicy }] },
  ],
};

module.exports = nextConfig;
