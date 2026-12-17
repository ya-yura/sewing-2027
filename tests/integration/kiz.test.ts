import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { getSystemPrisma } from "@/lib/db";
import { authRedis } from "@/lib/redis";
import { endSession, startSession } from "@/lib/auth/session";
import { parseCode } from "@/lib/kiz/parser";
import { insertCodes, pool } from "@/lib/kiz/pool";
import { POST as upload } from "../../app/api/kiz/import/route";
import { POST as bind } from "../../app/api/kiz/map/route";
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
let orderId: string;
const gtin14 = "04601234567893";
const raw = "01" + gtin14 + "215(C6)abcdef01\x1d91abcd\x1d92" + "X".repeat(44);
const origin = new URL(process.env.APP_URL!).origin;
const variant = { gtin14, color: "Мята", size: "S", mpBarcode: "0010212345678" };

beforeAll(async () => {
  shop = await sewingShop();
  orderId = (await shop.db.order.findFirstOrThrow()).id;
});
afterAll(async () => {
  await endSession();
  authRedis().disconnect();
  await shop.db.kizPool.deleteMany();
  await shop.db.orderGtinMap.deleteMany();
  await shop.cleanup();
  await getSystemPrisma().$disconnect();
});

function send(text: string, id = orderId) {
  const body = new FormData();
  body.set("orderId", id);
  body.set("file", new File([text], "коды.csv"));
  return upload(new Request(origin + "/api/kiz/import", { method: "POST", headers: { origin }, body }));
}
function map(data: object) {
  return bind(new Request(origin + "/api/kiz/map", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ orderId, ...data }),
  }));
}

it("проверяет тариф, срок триала и роль до чтения файла или привязки", async () => {
  const { db, tenant, worker } = shop;
  const owner = await db.user.create({ data: { tenantId: tenant.id, fullName: "Владелец", role: "OWNER" } });
  await startSession(owner);
  expect((await send(raw)).status).toBe(403);
  await db.tenant.update({ where: { id: tenant.id }, data: { planTier: "PRO", subscriptionUntil: new Date(0) } });
  expect((await map(variant)).status).toBe(403);
  await db.tenant.update({ where: { id: tenant.id }, data: { subscriptionUntil: new Date(Date.now() + 86400000) } });
  expect((await send(raw.replace("5(C6)", "5(C7)"))).status).toBe(200);
  await startSession(worker);
  expect((await send(raw)).status).toBe(403);
  expect((await map(variant)).status).toBe(403);
});

it("импортирует атомарно, защищает КИ при параллельной загрузке и фиксирует вариант один раз", async () => {
  const { db, tenant } = shop;
  const tech = await db.user.create({ data: { tenantId: tenant.id, fullName: "Технолог", role: "TECHNOLOGIST" } });
  await db.tenant.update({ where: { id: tenant.id }, data: { planTier: "FACTORY", subscriptionUntil: null } });
  await startSession(tech);
  const responses = await Promise.all([send([raw, "битая строка", raw].join("\n")), send(raw)]);
  expect(responses.map(res => res.status)).toEqual([200, 200]);
  const reports = await Promise.all(responses.map(res => res.json()));
  expect(reports.map(r => r.inserted).sort()).toEqual([0, 1]);
  expect(reports.map(r => r.duplicatesInPool).sort()).toEqual([0, 1]);
  expect(reports[0].errors[0].line).toBe(2);
  expect(reports[0].duplicatesInFile[0].line).toBe(3);
  const saved = await db.kizPool.findFirstOrThrow({ where: { kizCi: raw.slice(0, 31) } });
  expect(Buffer.from(saved.kizFullRaw)).toEqual(Buffer.from(raw));
  expect((await map({ ...variant, size: "M" })).status).toBe(400);
  const pair = await Promise.all([map(variant), map(variant)]);
  expect(pair.map(r => r.status).sort()).toEqual([200, 409]);
  await db.kizPool.update({ where: { id: saved.id }, data: { status: "VERIFIED" } });
  const result = await pool(db, orderId);
  expect(result?.rows[0]).toMatchObject(variant);
  expect(result?.variants[0]).toMatchObject({ color: "Мята", size: "S", VERIFIED: 1 });
  const item = parseCode(raw.replace(gtin14, "00000000000001"));
  await expect(db.$transaction(async tx => {
    await insertCodes(tx, tenant.id, orderId, [item]);
    throw new Error("Откат импорта");
  })).rejects.toThrow("Откат импорта");
  expect(await db.orderGtinMap.count({ where: { gtin14: item.gtin14 } })).toBe(0);
  expect(await db.kizPool.count({ where: { gtin14: item.gtin14 } })).toBe(0);
});

it("разрешает один КИ разным цехам, не позволяет перенести его между заказами цеха", async () => {
  const second = await sewingShop();
  const { db, tenant } = shop;
  const otherOrder = await second.db.order.findFirstOrThrow();
  const code = parseCode(raw.replace(gtin14, "00000000000003"));
  try {
    await expect(db.$transaction(tx => insertCodes(tx, tenant.id, otherOrder.id, [code]))).rejects.toMatchObject({ code: "P2025" });
    const copy = await db.order.findFirstOrThrow({ where: { id: orderId } });
    const duplicate = await db.order.create({ data: {
      tenantId: tenant.id, clientId: copy.clientId, modelId: copy.modelId, orderNumber: "Другой",
      deadlineAt: copy.deadlineAt, contractPriceUnit: copy.contractPriceUnit, matrixJson: [], techSnapshotJson: {},
    } });
    expect(await db.$transaction(tx => insertCodes(tx, tenant.id, orderId, [code]))).toBe(1);
    expect(await db.$transaction(tx => insertCodes(tx, tenant.id, duplicate.id, [code]))).toBe(0);
    expect(await db.orderGtinMap.count({ where: { orderId: duplicate.id } })).toBe(0);
    expect(await second.db.$transaction(tx => insertCodes(tx, second.tenant.id, otherOrder.id, [code]))).toBe(1);
  } finally {
    await second.db.kizPool.deleteMany();
    await second.db.orderGtinMap.deleteMany();
    await second.cleanup();
  }
});
