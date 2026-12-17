import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { getSystemPrisma, type Transaction } from "@/lib/db";
import { addAdjustment, closePeriod, removeAdjustment } from "@/lib/payroll/period";
import { breakdown, statement } from "@/lib/payroll/report";
import { sewingShop } from "./terminal-fixture";

let shop: Awaited<ReturnType<typeof sewingShop>>;
let bundleId: string;
beforeAll(async () => {
  shop = await sewingShop();
  bundleId = (await shop.bundle(1)).id;
});
afterAll(async () => {
  await shop?.cleanup();
  await getSystemPrisma().$disconnect();
});

const range = { start: "2026-02-01", end: "2026-02-15" };
async function scenario(run: (tx: Transaction, actor: { tenantId: string; userId: string }) => Promise<void>, blocked = false) {
  const rollback = new Error("Откат сценария");
  const result = shop.db.$transaction(async tx => {
    const tenantId = shop.tenant.id;
    const owner = await tx.user.create({ data: { tenantId, role: "OWNER", fullName: "Владелец" } });
    await run(tx, { tenantId, userId: owner.id });
    throw rollback;
  });
  if (blocked) await expect(result).rejects.toThrow("Расчётный период закрыт");
  else await expect(result).rejects.toBe(rollback);
}

function change() {
  return { type: "DEFECT" as const, amountRub: "10.55", periodDate: range.end,
    reason: "Затяжка", userId: shop.worker.id, bundleId };
}

function log(timestamp: string, inherited = false) {
  return { tenantId: shop.tenant.id, userId: shop.worker.id, bundleId, operationKey: randomUUID(),
    operationName: "Обработка", rateRub: new Prisma.Decimal("1.11"), qtyUnits: 20,
    totalRub: new Prisma.Decimal(inherited ? "0" : "22.20"), scannedAt: new Date(timestamp),
    isInheritedFromSplit: inherited, clientEventId: randomUUID() };
}

it("согласует детали, сводку и аудит, исключает наследование и соседние даты", () =>
  scenario(async (tx, actor) => {
    await tx.workLog.createMany({ data: [
      log("2026-01-31T20:59:59.999Z"), log("2026-01-31T21:00:00Z"), log("2026-02-15T20:59:59.999Z"),
      log("2026-02-15T21:00:00Z"), log("2026-02-02T10:00:00Z", true),
    ] });
    await addAdjustment(tx, actor, change());
    const filter = { ...range, userId: shop.worker.id };
    const report = await statement(tx, filter);
    expect(report.rows).toHaveLength(1);
    expect(report.totals).toMatchObject({ piece: "44.40", DEFECT: "-10.55", total: "33.85" });
    const details = (await breakdown(tx, filter)).get(shop.worker.id)!;
    expect(details.logs.map(row => row.date)).toEqual([range.start, range.end]);
    const entry = details.changes[0]!;
    expect(entry.bundle).toContain("Б-15");
    await removeAdjustment(tx, actor, entry.id);
    expect((await statement(tx, range)).totals.total).toBe("44.40");
    const audit = await tx.auditLog.findMany({ where: { entityId: entry.id, actorUserId: actor.userId } });
    expect(audit.map(row => row.action).sort()).toEqual(["PAYROLL_ADDED", "PAYROLL_REMOVED"]);
    expect(audit[0]?.diffJson).toMatchObject({ amountRub: "10.55", reason: "Затяжка", bundleId });
  }));

it("закрывает открытый период и отклоняет изменения обеих границ", () =>
  scenario(async (tx, actor) => {
    await addAdjustment(tx, actor, change());
    const { id } = await tx.payrollAdjustment.findFirstOrThrow();
    await tx.payrollPeriod.create({ data: { tenantId: actor.tenantId, startDate: new Date(range.start), endDate: new Date(range.end) } });
    await closePeriod(tx, actor, range);
    expect(await tx.payrollPeriod.findFirst()).toMatchObject({ status: "CLOSED", closedById: actor.userId });
    await expect(removeAdjustment(tx, actor, id)).rejects.toMatchObject({ status: 409 });
    await expect(addAdjustment(tx, actor, { ...change(), periodDate: range.start })).rejects.toMatchObject({ status: 409 });
    await expect(closePeriod(tx, actor, { ...range, end: "2026-02-28" })).rejects.toMatchObject({ status: 409 });
    await addAdjustment(tx, actor, { ...change(), periodDate: "2026-02-16" });
  }));

it.each(["скан", "наследование", "создание", "перенос", "удаление", "открытие", "пересечение"])(
  "PostgreSQL защищает закрытый период при прямой записи — %s", kind =>
    scenario(async (tx, actor) => {
      await addAdjustment(tx, actor, change());
      await closePeriod(tx, actor, range);
      switch (kind) {
        case "скан": case "наследование":
          await tx.workLog.create({ data: log("2026-01-31T21:00:00Z", kind === "наследование") }); break;
        case "создание":
          await tx.payrollAdjustment.create({ data: { ...change(), tenantId: actor.tenantId, createdById: actor.userId,
            amountRub: new Prisma.Decimal("1"), periodDate: new Date(range.end) } }); break;
        case "перенос":
          await tx.payrollAdjustment.updateMany({ data: { periodDate: new Date("2026-02-16") } }); break;
        case "удаление": await tx.payrollAdjustment.deleteMany(); break;
        case "открытие": await tx.payrollPeriod.updateMany({ data: { status: "OPEN" } }); break;
        case "пересечение":
          await tx.payrollPeriod.create({ data: { tenantId: actor.tenantId, startDate: new Date(range.end),
            endDate: new Date("2026-02-18"), status: "CLOSED" } }); break;
      }
    }, true));
