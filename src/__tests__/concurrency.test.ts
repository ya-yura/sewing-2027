import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { getSystemPrisma } from "@/lib/db";
import { authRedis } from "@/lib/redis";
import { startSession, endSession } from "@/lib/auth/session";
import { parseCode } from "@/lib/kiz/parser";
import { insertCodes, bindGtin } from "@/lib/kiz/pool";
import { POST as scan } from "../../app/api/terminal/work-logs/route";
import { POST as reserve } from "../../app/api/packing/route";
import { sewingShop } from "../../tests/integration/terminal-fixture";

const cookies = new AsyncLocalStorage<Map<string, string>>();
vi.mock("next/headers", () => ({
  cookies: async () => {
    const jar = cookies.getStore()!;
    return {
      get: (name: string) => ({ value: jar.get(name) }),
      set: (name: string, value: string) => jar.set(name, value),
      delete: (name: string) => jar.delete(name),
    };
  },
}));
// Проверяем весь путь до фиксации резерва. Тестовые этикетки не отправляем рабочему воркеру.
vi.mock("@/lib/kiz/jobs", () => ({
  labelQueue: () => ({ add: async () => {} }), signature: () => "test",
}));

let shop: Awaited<ReturnType<typeof sewingShop>>;
beforeAll(async () => { shop = await sewingShop(); });
afterAll(async () => {
  authRedis().disconnect();
  await shop.db.kizPool.deleteMany();
  await shop.db.orderGtinMap.deleteMany();
  await shop.cleanup();
  await getSystemPrisma().$disconnect();
});

async function race(users: Parameters<typeof startSession>[0][], handler: typeof scan, path: string, payload: (i: number) => object) {
  const url = new URL(path, process.env.APP_URL);
  const clients = await Promise.all(users.map(user => cookies.run(new Map<string, string>(), async () => {
    await startSession(user);
    return cookies.getStore()!;
  })));
  try {
    return await Promise.all(clients.map((jar, i) => cookies.run(jar, () => handler(new Request(url, {
      method: "POST", headers: { origin: url.origin, "content-type": "application/json" }, body: JSON.stringify(payload(i)),
    })))));
  } finally {
    await Promise.all(clients.map(jar => cookies.run(jar, endSession)));
  }
}

it("пять швей одновременно закрывают одну операцию — начисление ровно одно", async () => {
  const { db, tenant, worker, other, keys } = shop;
  const bundle = await shop.bundle(1);
  const users = [worker, other, ...await db.user.createManyAndReturn({ data: [3, 4, 5].map(i => ({
    tenantId: tenant.id, role: "SEAMSTRESS" as const, fullName: "Швея " + i,
  })) })];
  const operationKey = keys[0]!;
  const responses = await race(users, scan, "/api/terminal/work-logs", () => ({
    qrToken: bundle.qrToken, operationKeys: [operationKey], clientEventId: randomUUID(),
  }));
  const winner = responses.findIndex(r => [200, 201].includes(r.status));
  expect(winner).toBeGreaterThanOrEqual(0);
  expect(responses.filter(r => r.status === 409)).toHaveLength(4);
  const logs = await db.workLog.findMany({ where: { bundleId: bundle.id, operationKey } });
  expect(logs).toHaveLength(1);
  expect(logs[0]!.userId).toBe(users[winner]!.id);
  expect(logs[0]!.totalRub.toFixed(2)).toBe("210.00");
}, 30000);

it("SKIP LOCKED — две пачки по 10 из пула 15, частичная выдача откатывается", async () => {
  const { db, tenant } = shop;
  const tenantId = tenant.id;
  const pair = await Promise.all([shop.bundle(2), shop.bundle(3)]);
  const { orderId, size, color } = pair[0];
  const gtin14 = "04601234567893";
  const codes = Array.from({ length: 15 }, (_, i) =>
    parseCode("01" + gtin14 + "215" + String(i).padStart(12, "0") + "\x1d91abcd\x1d92" + "X".repeat(44)));
  await db.$transaction(async tx => {
    await tx.tenant.update({ where: { id: tenantId }, data: { planTier: "PRO" } });
    await tx.bundle.updateMany({ where: { id: { in: pair.map(b => b.id) } },
      data: { qtyCurrent: 10, qtyInitial: 10, status: "QC_PASSED" } });
    await insertCodes(tx, tenantId, orderId, codes);
    await bindGtin(tx, { orderId, gtin14, size, color, mpBarcode: "0000123456789" });
  });
  const packers = await db.user.createManyAndReturn({ data: [1, 2].map(i => ({
    tenantId, role: "PACKER_QC" as const, fullName: "Упаковщик " + i,
  })) });
  const responses = await race(packers, reserve, "/api/packing", i => ({
    action: "reserve", qrToken: pair[i]!.qrToken, count: 10, composition: "Хлопок", date: "2026-12-17", height: "40",
  }));
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  const win = responses.findIndex(r => r.ok);
  expect((await responses[1 - win]!.json()).error).toContain("свободно 5 из 10");
  const issued: { kizCi: string }[] = (await responses[win]!.json()).card.printed;
  expect(issued).toHaveLength(10);
  expect(new Set(issued.map(row => row.kizCi)).size).toBe(10);
  const saved = await db.kizPool.findMany({ where: { orderId, gtin14, status: "PRINTED" } });
  expect(saved.map(row => row.kizCi).sort()).toEqual(issued.map(row => row.kizCi).sort());
  expect(saved.every(row => row.bundleId === pair[win]!.id)).toBe(true);
  expect(await db.kizPool.count({ where: { orderId, gtin14, status: "FREE", bundleId: null } })).toBe(5);
}, 30000);
