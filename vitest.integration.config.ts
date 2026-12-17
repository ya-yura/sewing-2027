import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";
import base from "./vitest.config.ts";

if (existsSync(".env.test")) loadEnvFile(".env.test");
if (existsSync(".env")) loadEnvFile();

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    name: "integration",
    include: ["tests/integration/**/*.test.ts", "src/__tests__/concurrency.test.ts"],
    // Сценарии SERIALIZABLE используют общие таблицы. Гонки внутри тестов остаются параллельными.
    fileParallelism: false,
    testTimeout: 10000,
  },
});
