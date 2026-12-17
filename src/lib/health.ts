import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { envSchema } from "./env";
import { pingRedis } from "./redis";

const globalDb = globalThis as typeof globalThis & { healthDb?: PrismaClient };

// Только проверка соединения. Бизнес-данные здесь не запрашиваются.
export async function pingPostgres(url: string) {
  const db = globalDb.healthDb ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url,
      connectionTimeoutMillis: 1500,
      query_timeout: 1500,
      max: 2,
    }),
  });
  await db.$queryRaw`SELECT 1`;
  return true;
}

export async function checkHealth() {
  const { DATABASE_URL, REDIS_URL } = envSchema.pick({ DATABASE_URL: true, REDIS_URL: true }).parse(process.env);
  const [postgres, redis] = await Promise.all([
    pingPostgres(DATABASE_URL).catch(() => false),
    pingRedis(REDIS_URL).catch(() => false),
  ]);
  return { status: postgres && redis ? "ok" : "error", postgres, redis } as const;
}
