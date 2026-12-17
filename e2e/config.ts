import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

if (existsSync(".env.test")) loadEnvFile(".env.test");
if (existsSync(".env")) loadEnvFile();
const db = new URL(process.env.DATABASE_URL ?? "about:blank");
if (!["localhost", "127.0.0.1"].includes(db.hostname) || !/^\/shveypotok_test\w*$/.test(db.pathname)) {
  throw new Error("Для E2E нужна локальная DATABASE_URL базы shveypotok_test.");
}
const baseURL = "http://localhost:3110";
export default defineConfig({
  testDir: "./e2e",
  timeout: 180000,
  workers: 1,
  use: {
    actionTimeout: 30000,
    baseURL, channel: process.env.PLAYWRIGHT_CHANNEL,
    serviceWorkers: "block", extraHTTPHeaders: { "X-Real-IP": "127.0.0.1" },
  },
  webServer: {
    timeout: 180000,
    command: "npm start", url: baseURL + "/api/health",
    env: { PORT: "3110", APP_URL: baseURL },
    reuseExistingServer: false,
  },
});
