/** @type {import("next").NextConfig} */
const config = {
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: "/portal/:path*", headers: [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      { key: "Cache-Control", value: "private, no-store" },
      { key: "X-Frame-Options", value: "DENY" },
    ] }];
  },
  serverExternalPackages: ["ioredis", "pg", "@prisma/adapter-pg", "pdfjs-dist"],
};

export default config;
