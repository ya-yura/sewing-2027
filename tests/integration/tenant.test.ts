import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getTenantPrisma, getSystemPrisma } from "@/lib/db";

const tenantA = randomUUID();
const tenantB = randomUUID();
const a = getTenantPrisma(tenantA);
const b = getTenantPrisma(tenantB);
const shops = [[tenantA, a], [tenantB, b]] as const;
const id = randomUUID();
const portalToken = randomUUID();

beforeAll(async () => {
  for (const [tenantId, db] of shops) {
    await db.tenant.create({ data: { id: tenantId, name: "Тестовый цех", inn: "0000000000" } });
  }
  await a.client.create({ data: { tenantId: tenantA, name: "Заказчик А" } });
  await b.client.create({ data: { id, tenantId: tenantB, name: "Заказчик Б", portalToken } });
});

afterAll(async () => {
  for (const [tenantId, db] of shops) {
    await db.client.deleteMany({ where: { tenantId } });
    await db.tenant.deleteMany({ where: { id: tenantId } });
  }
  await getSystemPrisma().$disconnect();
});

it("не раскрывает чужой цех через уникальные поля, связи, фильтры и агрегаты", async () => {
  expect(await a.tenant.findUnique({ where: { id: tenantB } })).toBeNull();
  expect(await a.client.findUnique({ where: { portalToken } })).toBeNull();
  await expect(a.client.findUniqueOrThrow({ where: { id } })).rejects.toMatchObject({ code: "P2025" });
  expect(await a.client.findFirst({ where: { tenantId: tenantB } })).toBeNull();
  expect(await a.client.findMany({ where: { OR: [{ id }, { tenantId: tenantB }] } })).toEqual([]);
  expect(await a.tenant.findMany({ include: { clients: { where: { name: "Заказчик А" } } } })).toEqual([
    expect.objectContaining({ id: tenantA, clients: [expect.objectContaining({ tenantId: tenantA })] }),
  ]);
  expect(await a.client.count({ where: { id } })).toBe(0);
  expect(await a.client.aggregate({ where: { id }, _count: true })).toEqual({ _count: 0 });
  expect(await a.client.groupBy({ by: ["tenantId"] })).toEqual([{ tenantId: tenantA }]);
});

it("не изменяет и не удаляет чужие записи, в том числе в транзакции и через upsert", async () => {
  const data = { name: "Попытка перезаписи" };
  await expect(a.client.update({ where: { id }, data })).rejects.toMatchObject({ code: "P2025" });
  await expect(a.client.delete({ where: { portalToken } })).rejects.toMatchObject({ code: "P2025" });
  await expect(a.client.upsert({
    where: { portalToken }, update: data, create: { ...data, tenantId: tenantB, portalToken },
  })).rejects.toMatchObject({ code: "P2002" });
  await a.$transaction(async tx => {
    expect(await tx.client.findUnique({ where: { id } })).toBeNull();
    expect(await tx.client.updateMany({ where: { id }, data })).toEqual({ count: 0 });
    expect(await tx.client.deleteMany({ where: { tenantId: tenantB } })).toEqual({ count: 0 });
  });
  expect(await b.client.findUniqueOrThrow({ where: { id } })).toMatchObject({
    name: "Заказчик Б", tenantId: tenantB, portalToken,
  });
});

it("создаёт записи только в своём цехе и не позволяет перенести их в другой", async () => {
  const data = { name: "Подмена цеха", tenantId: tenantB };
  const own = await a.client.create({ data });
  expect(own.tenantId).toBe(tenantA);
  const rows = await a.client.createManyAndReturn({ data: [data, data] });
  expect(rows.map(row => row.tenantId)).toEqual([tenantA, tenantA]);
  const where = { id: own.id };
  await expect(a.client.update({ where, data: { tenantId: { set: tenantB } } }))
    .rejects.toThrow("идентификатор цеха");
  await expect(a.client.updateMany({ where, data: { tenantId: tenantB } })).rejects.toThrow("идентификатор цеха");
  await expect(a.tenant.update({ where: { id: tenantA }, data: { id: tenantB } }))
    .rejects.toThrow("идентификатор цеха");
  await expect(a.tenant.update({
    where: { id: tenantA }, data: { clients: { connect: { id } } },
  })).rejects.toThrow("Вложенная запись");
  const updated = await a.client.upsert({ where, update: { name: "Свой заказчик" }, create: data });
  expect(updated).toMatchObject({ name: "Свой заказчик", tenantId: tenantA });
  expect(await b.client.count()).toBe(1);
});

it("PostgreSQL отклоняет ссылку на заказчика другого цеха", async () => {
  await expect(a.m15Receipt.create({
    data: { tenantId: tenantA, clientId: id, docNumber: "М-15", docDate: new Date() },
  })).rejects.toMatchObject({ code: "P2003" });
});
