import { afterAll, beforeAll, expect, it } from "vitest";
import { getSystemPrisma, lockFreeCodes } from "@/lib/db";
import { parseCode } from "@/lib/kiz/parser";
import { insertCodes, bindGtin } from "@/lib/kiz/pool";
import { pack } from "@/lib/kiz/packing";
import { sewingShop } from "./terminal-fixture";

let shop: Awaited<ReturnType<typeof sewingShop>>;
const gtin14 = "04601234567893";
const codes = Array.from({ length: 41 }, (_, i) =>
  parseCode("01" + gtin14 + "215(C6)" + String(i).padStart(8, "0") + "\x1d91abcd\x1d92" + "X".repeat(44)));

beforeAll(async () => { shop = await sewingShop(); });
afterAll(async () => {
  await shop.db.kizPool.deleteMany();
  await shop.db.orderGtinMap.deleteMany();
  await shop.cleanup();
  await getSystemPrisma().$disconnect();
});

it("FOR UPDATE SKIP LOCKED выдаёт разные КИ при незавершённом первом резерве", async () => {
  const { db, tenant, bundle } = shop;
  const a = await bundle(1), b = await bundle(2), c = await bundle(3);
  const { orderId, size, color, qrToken } = a;
  const reserve = { action: "reserve", qrToken, composition: "Хлопок", date: "2026-12-17", height: "40", count: 20 } as const;
  const run = (input: Parameters<typeof pack>[2]) => db.$transaction(tx => pack(tx, tenant.id, input));
  await expect(run(reserve)).rejects.toThrow("Не завершена");
  await db.bundle.updateMany({ data: { status: "QC_PASSED" } });
  await expect(run(reserve)).rejects.toThrow("Технологу");
  await db.$transaction(async tx => {
    await insertCodes(tx, tenant.id, orderId, codes);
    await bindGtin(tx, { orderId, gtin14, size, color, mpBarcode: "0000123456789" });
  });
  await expect(db.$transaction(tx => lockFreeCodes(tx, b.id, orderId, gtin14, 1))).rejects.toThrow("SQL");
  const [first, second] = await db.$transaction(async tx => {
    const held = await pack(tx, tenant.id, reserve);
    // Вторая транзакция обязана завершиться до COMMIT первой.
    const other = await run({ ...reserve, qrToken: b.qrToken });
    return [held.card.printed, other.card.printed] as const;
  }, { timeout: 10000 });
  expect(new Set([...first, ...second].map(row => row.kizCi)).size).toBe(40);
  await expect(run({ ...reserve, qrToken: c.qrToken })).rejects.toThrow("свободно 1 из 20");
  expect(await db.kizPool.count({ where: { status: "FREE" } })).toBe(1);
  await expect(run(reserve)).rejects.toThrow("Остаток");
  const verify = { action: "verify", qrToken, boxCode: "BOX-001", scan: first[0]!.kizCi + "91abcd92" } as const;
  await expect(run({ ...verify, scan: second[0]!.kizCi })).rejects.toThrow("СТОП");
  const race = await Promise.allSettled([run(verify), run(verify)]);
  expect(race.filter(row => row.status === "fulfilled")).toHaveLength(1);
  await run({ action: "damage", qrToken, id: first[1]!.id });
  await expect(run({ ...verify, scan: first[1]!.kizCi })).rejects.toThrow("СТОП");
  const replacement = await run({ ...reserve, count: 1 });
  expect(replacement.ids).toHaveLength(1);
  for (const row of replacement.card.printed) await run({ ...verify, scan: row.kizCi });
  expect(await db.kizPool.count({ where: { bundleId: a.id, status: "VERIFIED", boxCode: "BOX-001" } })).toBe(20);
  expect((await db.bundle.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("PACKED");
}, 30000);
