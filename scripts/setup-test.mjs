import { existsSync, writeFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { execFileSync } from "node:child_process";

if (existsSync(".env")) loadEnvFile();
if (existsSync(".env.test")) {
  throw new Error("Файл .env.test уже существует. Проверьте адреса перед повторной миграцией.");
}
const db = new URL(process.env.DATABASE_URL);
const redis = new URL(process.env.REDIS_URL);
if (![db, redis].every(url => ["localhost", "127.0.0.1"].includes(url.hostname))) {
  throw new Error("Для тестов нужны локальные PostgreSQL и Redis.");
}
db.pathname = "/shveypotok_test";
redis.pathname = "/11";
const vars = { DATABASE_URL: db.href, REDIS_URL: redis.href, APP_URL: "http://localhost:3110" };
execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
  stdio: "inherit", env: { ...process.env, ...vars },
});
writeFileSync(".env.test", Object.entries(vars).map(([k, v]) => k + "=" + v + "\n").join(""), {
  flag: "wx", mode: 0o600,
});
