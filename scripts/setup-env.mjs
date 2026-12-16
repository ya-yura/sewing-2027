import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const secret = () => randomBytes(32).toString("hex");
const env = readFileSync(".env.example", "utf8")
  .replaceAll("local-postgres-password", secret())
  .replace("local-auth-secret-change-before-use", secret())
  .replace("local-minio-password", secret());

try {
  writeFileSync(".env", env, { flag: "wx", mode: 0o600 });
  console.log("Создан локальный .env. Токены внешних сервисов оставлены тестовыми.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log("Файл .env уже существует. Содержимое сохранено.");
}
