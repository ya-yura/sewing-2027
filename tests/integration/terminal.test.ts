import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { getSystemPrisma } from "@/lib/db";
import { authRedis } from "@/lib/redis";
import { endSession, startSession } from "@/lib/auth/session";
import { earnings } from "@/lib/terminal/earnings";
import { accountingDates } from "@/lib/payroll/calc";
import { readCard } from "@/lib/terminal/work";
import { POST } from "../../app/api/terminal/work-logs/route";
import { GET as session } from "../../app/api/terminal/session/route";
import { POST as logout } from "../../app/api/auth/logout/route";
import { sewingShop } from "./terminal-fixture";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => ({ value: jar.get(name) }),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

let shop: Awaited<ReturnType<typeof sewingShop>>;
beforeAll(async () => { shop = await sewingShop(); });
afterAll(async () => {
  await endSession();
  authRedis().disconnect();
  await shop?.cleanup();
  await getSystemPrisma().$disconnect();
});

function post(body: object, scope?: string) {
  const url = new URL("/api/terminal/work-logs", process.env.APP_URL);
  return POST(new Request(url, { method: "POST", headers: {
    origin: url.origin, "content-type": "application/json", ...(scope ? { "x-operator": scope } : {}),
  }, body: JSON.stringify(body) }));
}

it("POST пересчитывает сумму по снимку, повтор скана возвращает исходную сумму", async () => {
  const { worker, db, keys } = shop;
  await startSession(worker);
  const { qrToken, id } = await shop.bundle(1);
  const data = { qrToken, clientEventId: randomUUID(), operationKeys: keys.slice(0, 2) };
  const response = await post({ ...data, totalRub: "9000", rateRub: "0", qtyUnits: 1, userId: shop.other.id });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ totalRub: "420.00", replayed: false });
  expect(await (await post({ ...data, operationKeys: [...data.operationKeys].reverse() })).json())
    .toEqual({ totalRub: "420.00", replayed: true });
  expect((await post({ ...data, operationKeys: keys.slice(2) })).status).toBe(409);
  expect(await db.workLog.count({ where: { userId: worker.id, scanId: data.clientEventId } })).toBe(2);
  expect((await readCard(db, qrToken)).tasks[0]?.done?.by).toBe("Анна К.");
  await startSession(shop.other);
  expect((await post(data)).status).toBe(409);
  const rejected = await post({ ...data, clientEventId: randomUUID(), operationKeys: [keys[2], keys[0]] });
  expect(rejected.status).toBe(409);
  expect((await rejected.json()).error).toMatch(/Стачать плечи.*Анна К\. в \d\d:\d\d/);
  expect(await db.workLog.count({ where: { bundleId: id } })).toBe(2);
});

it("POST при гонке одинаковых событий и при разных событиях начисляет каждую операцию один раз", async () => {
  await startSession(shop.worker);
  const { qrToken, id } = await shop.bundle(2);
  const data = { qrToken, operationKeys: shop.keys.slice(0, 3), clientEventId: randomUUID() };
  const pair = await Promise.all([post(data), post(data)]);
  expect(pair.map(r => r.status)).toEqual([200, 200]);
  expect((await Promise.all(pair.map(r => r.json()))).map(row => row.replayed).sort()).toEqual([false, true]);
  const send = () => post({ qrToken, operationKeys: shop.keys.slice(3), clientEventId: randomUUID() });
  const race = await Promise.all([send(), send()]);
  expect(race.map(r => r.status).sort()).toEqual([200, 409]);
  expect(await shop.db.workLog.count({ where: { bundleId: id } })).toBe(4);
});

it("POST проверяет роль, владельца очереди, снимок и состояние пачки", async () => {
  const { qrToken, id } = await shop.bundle(3);
  const data = { qrToken, operationKeys: shop.keys.slice(0, 1), clientEventId: randomUUID() };
  await startSession(shop.cutter);
  expect((await post(data)).status).toBe(403);
  await startSession(shop.worker);
  const { scope } = await (await session(new Request("http://localhost/api/terminal/session"))).json();
  await startSession(shop.other);
  expect((await post(data, scope)).status).toBe(403);
  const url = new URL("/api/auth/logout", process.env.APP_URL);
  expect((await logout(new Request(url, { method: "POST",
    headers: { origin: url.origin, "content-type": "application/json", "x-operator": scope },
  }))).status).toBe(403);
  expect((await post({ ...data, operationKeys: [randomUUID()] })).status).toBe(400);
  expect((await post({ ...data, qrToken: randomUUID() })).status).toBe(404);
  await shop.db.bundle.update({ where: { id }, data: { qtyCurrent: 0, status: "WRITTEN_OFF" } });
  expect((await post(data)).status).toBe(409);
  expect(await shop.db.workLog.count({ where: { bundleId: id } })).toBe(0);
});

it("POST отклоняет унаследованную операцию и не добавляет её к заработку", async () => {
  const { db, other, tenant, keys } = shop;
  const { id, qrToken } = await shop.bundle(4);
  await startSession(other, true);
  await db.workLog.create({ data: {
    tenantId: tenant.id, bundleId: id, operationKey: keys[0]!, operationName: "Стачать плечи",
    userId: other.id, qtyUnits: 20, scannedAt: new Date(), rateRub: new Prisma.Decimal("10.50"),
    totalRub: new Prisma.Decimal("0"), isInheritedFromSplit: true, clientEventId: randomUUID(),
  } });
  const result = await post({ qrToken, operationKeys: [keys[0]], clientEventId: randomUUID() });
  expect(result.status).toBe(409);
  expect((await result.json()).error).toMatch(/Мария С\. в \d\d:\d\d/);
  expect((await earnings(db, other.id))[0]?.bundles).toEqual([]);
});

it("заработок учитывает расчётный период, московскую дату и только свои корректировки", async () => {
  const { db, tenant, worker, other, cutter } = shop;
  const now = new Date("2025-03-02T21:15:00Z");
  const { today } = accountingDates(now);
  const startDate = new Date("2025-02-25");
  const tenantId = tenant.id;
  await db.payrollPeriod.create({ data: { tenantId, startDate, endDate: new Date("2025-03-24") } });
  const common = { tenantId, userId: worker.id, createdById: cutter.id, periodDate: new Date(today), reason: "Тест" };
  await db.payrollAdjustment.createMany({ data: [
    { ...common, type: "BONUS", amountRub: new Prisma.Decimal("100.01") },
    { ...common, type: "ADVANCE", amountRub: new Prisma.Decimal("12.03") },
    { ...common, type: "DEFECT", amountRub: new Prisma.Decimal("5"), periodDate: startDate },
    { ...common, type: "HOURLY", amountRub: new Prisma.Decimal("20"), userId: other.id },
  ] });
  expect((await earnings(db, worker.id, now)).map(row => row.total)).toEqual(["87.98", "87.98", "82.98"]);
});
