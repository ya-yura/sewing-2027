import { expect, it } from "vitest";
import { pingPostgres } from "@/lib/health";
import { envSchema } from "@/lib/env";

it("PostgreSQL отвечает на запрос Prisma", async () => {
  const url = envSchema.shape.DATABASE_URL.parse(process.env.DATABASE_URL);
  await expect(pingPostgres(url)).resolves.toBe(true);
});
