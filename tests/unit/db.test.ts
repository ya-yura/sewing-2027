import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";

vi.stubEnv("DATABASE_URL", "postgresql://localhost:1/unused");
const { getTenantPrisma, getSystemPrisma } = await import("@/lib/db");
afterAll(async () => {
  await getSystemPrisma().$disconnect();
  vi.unstubAllEnvs();
});

it.each(["", " ", "\t\n"])("отклоняет пустой идентификатор цеха %j", tenantId => {
  expect(() => getTenantPrisma(tenantId)).toThrow("Не указан идентификатор цеха");
});

it("запрещает прямой SQL и вложенную запись до обращения к базе", async () => {
  const db = getTenantPrisma(randomUUID());
  await expect(db.$queryRaw`SELECT 1`).rejects.toThrow("SQL");
  await expect(db.$executeRawUnsafe("SELECT 1")).rejects.toThrow("SQL");
  await expect(db.client.create({
    data: { name: "Заказчик", tenant: { connect: { id: randomUUID() } } },
  })).rejects.toThrow("Вложенная запись");
});

it("добавляет условие цеха, сохраняя исходный AND и уникальный ключ", async () => {
  const tenantId = randomUUID();
  const where = { id: randomUUID(), AND: { name: "Заказчик" } };
  const db = getTenantPrisma(tenantId).$extends({
    query: {
      client: {
        async findUnique({ args }) {
          expect(args.where).toEqual({ id: where.id, AND: [where.AND, { tenantId }] });
          return null;
        },
      },
    },
  });
  await db.client.findUnique({ where });
  expect(where.AND).toEqual({ name: "Заказчик" });
});
