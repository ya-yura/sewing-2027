import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";
import { envSchema, getEnv } from "@/lib/env";

const example = parseEnv(readFileSync(".env.example", "utf8"));

describe("Переменные окружения", () => {
  it("принимает шаблон и отбрасывает посторонние переменные процесса", () => {
    const env = getEnv(example);
    expect(env.APP_URL).toBe("http://localhost:3001");
    expect(env).not.toHaveProperty("POSTGRES_PASSWORD");
  });

  it.each(Object.keys(envSchema.shape))("требует %s", (key) => {
    expect(() => getEnv({ ...example, [key]: " " })).toThrow(key);
  });

  it.each([
    ["DATABASE_URL", "https://example.test/db"],
    ["REDIS_URL", "redis://localhost/test"],
    ["APP_URL", "не адрес"],
    ["AUTH_SECRET", "short-secret"],
    ["TELEGRAM_BOT_TOKEN", "invalid-token"],
  ])("не раскрывает значение %s в ошибке", (key, value) => {
    const parse = () => getEnv({ ...example, [key]: value });
    expect(parse).toThrow(key);
    expect(parse).not.toThrow(value);
  });
});
