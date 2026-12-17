/** @type {import("next").NextConfig} */
const config = {
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["ioredis", "pg", "@prisma/adapter-pg", "pdfjs-dist"],
};

export default config;
