import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    name: "unit",
    // Одновременный рендер PDF и штрихкодов расходует много памяти на небольших машинах.
    maxWorkers: 2,
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "src/lib/kiz/__tests__/**/*.test.ts"],
  },
});
