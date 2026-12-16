import { defineConfig } from "prisma/config";
import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";

if (existsSync(".env")) loadEnvFile();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { seed: "node --import tsx prisma/seed.ts" },
  datasource: { url: process.env.DATABASE_URL },
});
