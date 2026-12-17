import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { getSystemPrisma, getTenantPrisma, type Transaction } from "@/lib/db";
import { createOrder, recordCut, splitBundle } from "@/lib/orders";
import { cutInput, orderInput, snapshotSchema } from "@/lib/order-input";
import { modelInput } from "@/lib/production-input";
import { saveModel } from "@/lib/models";
import { tollingReport } from "@/lib/reports/tollingReport";

afterAll(() => getSystemPrisma().$disconnect());

const decimal = (n: string) => new Prisma.Decimal(n);
const matrix = [{ size: "S", color: "Мята", qty: 22 }];
const day = "2026-12-16";

async function setup(tx: Transaction, tenantId: string) {
  await tx.tenant.create({ data: { name: "Тест раскроя", inn: "0000000000" } });
  const { id: userId } = await tx.user.create({ data: { tenantId, role: "TECHNOLOGIST", fullName: "Технолог" } });
  const { id: clientId } = await tx.client.create({ data: { tenantId, name: "Заказчик" } });
  const { id: modelId } = await saveModel(tx, tenantId, modelInput.parse({
    clientId, name: "Топ", skuInternal: "Т-1", sizes: ["S"], colors: ["Мята"], removePhoto: false,
    norms: [{ size: "S", material: "Шёлк", unit: "M", qty: "0.420", kind: "FABRIC" }],
    operations: [{ name: "Втачать рукав", rateRub: "25.50", equipment: "Оверлок", stage: "SEWING",
      normSeconds: "70", isRequired: true }],
  }));
  const { id: orderId } = await createOrder(tx, tenantId, orderInput.parse({
    clientId, modelId, orderNumber: "Т-24", deadline: day, matrix, contractPriceUnit: "135.35",
  }));
  const receipt = await tx.m15Receipt.create({ data: { tenantId, clientId, docNumber: "А", docDate: new Date(day) } });
  const ids = [randomUUID(), randomUUID()].sort();
  const rolls = ids.map((id, i) => {
    const qty = decimal(i === 0 ? "10" : "1");
    return { tenantId, id, clientId, m15ReceiptId: receipt.id, materialName: "Шёлк", color: "Мята",
      qtyDoc: qty, qtyFact: qty, qtyRemaining: qty, unit: "M" as const };
  });
  await tx.fabricRoll.createMany({ data: rolls });
  const cut = cutInput.parse({ id: randomUUID(), orderId, cutDate: day, bundleSize: 20, matrix, rolls: [{
    fabricRollId: ids[0], CUT: "9", RETURN_REST: "0.5", WASTE_NORM: "0.4", WASTE_OVER: "0.1", DEFECT: "1",
  }] });
  return { actor: { tenantId, userId }, orderId, modelId, ids, cut };
}

type Fixture = Awaited<ReturnType<typeof setup>>;
async function scenario(run: (tx: Transaction, data: Fixture) => Promise<void>, failure?: string) {
  const tenantId = randomUUID();
  const rollback = new Error("Откат сценария");
  const result = getTenantPrisma(tenantId).$transaction(async tx => {
    await run(tx, await setup(tx, tenantId));
    throw rollback;
  }, { timeout: 15000 });
  if (failure) await expect(result).rejects.toThrow(failure);
  else await expect(result).rejects.toBe(rollback);
}

it("снимок сохраняет операции, расценки, нормы и сетку после изменения модели", () =>
  scenario(async (tx, { modelId, orderId, actor, cut }) => {
    await tx.techOperation.deleteMany({ where: { modelId } });
    await tx.model.update({ where: { id: modelId }, data: {
      name: "Другое название", sizesJson: ["L"], colorsJson: ["Лайм"], consumptionNormsJson: [],
    } });
    const saved = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    const snapshot = snapshotSchema.parse(saved.techSnapshotJson);
    expect(snapshot.modelName).toBe("Топ");
    expect(snapshot.operations[0]).toMatchObject({ name: "Втачать рукав", rateRub: "25.50", normSeconds: 70 });
    expect(snapshot.norms[0]).toMatchObject({ size: "S", qty: "0.420" });
    await recordCut(tx, actor, cut);
    expect(await tx.bundle.count()).toBe(2);
    const report = await tollingReport(tx, saved.clientId, { orderId });
    expect(report?.rows[0]).toEqual(["Шёлк", "Мята", "м", "0.000", "10.000", "9.240", "9.000", "0.400",
      "0.100", "1.000", "0.500", "0.000", "0.000", "0.000"]);
    expect(report?.header.join(" ")).toContain("М-15 № А");
  }));

it("PostgreSQL не позволяет перезаписать снимок", () =>
  scenario(async (tx, { orderId }) => {
    await tx.order.update({ where: { id: orderId }, data: { techSnapshotJson: {} } });
  }, "Снимок техкарты заказа нельзя изменять"));

it("при нехватке второго рулона откатывает первый рулон, акт, журнал и пачки", async () => {
  const tenantId = randomUUID();
  const db = getTenantPrisma(tenantId);
  const { cut, actor, ids } = await db.$transaction(tx => setup(tx, tenantId));
  try {
    const invalid = cutInput.parse({ ...cut, rolls: [...cut.rolls, { ...cut.rolls[0], fabricRollId: ids[1] }] });
    await expect(db.$transaction(tx => recordCut(tx, actor, invalid), { isolationLevel: "Serializable" }))
      .rejects.toThrow("недостаточно");
    const roll = await db.fabricRoll.findUniqueOrThrow({ where: { id: ids[0]! } });
    expect(roll.qtyRemaining.toFixed(3)).toBe("10.000");
    expect(roll.status).toBe("IN_STOCK");
    expect(await db.cutBatch.count()).toBe(0);
    expect(await db.fabricMovement.count()).toBe(0);
    expect(await db.bundle.count()).toBe(0);
  } finally {
    await db.fabricRoll.deleteMany({});
    await db.m15Receipt.deleteMany({});
    await db.order.deleteMany({});
    await db.techOperation.deleteMany({});
    await db.model.deleteMany({});
    await db.client.deleteMany({});
    await db.user.deleteMany({});
    await db.tenant.deleteMany({});
  }
});

it("отклоняет чужой рулон и привязывает все пять движений к одному акту", () =>
  scenario(async (tx, { actor, ids, cut }) => {
    const { tenantId } = actor;
    const client = await tx.client.create({ data: { tenantId, name: "Другой бренд" } });
    const header = await tx.m15Receipt.create({ data: { tenantId, clientId: client.id, docNumber: "Б", docDate: new Date(day) } });
    await tx.fabricRoll.update({ where: { id: ids[1]! }, data: { clientId: client.id, m15ReceiptId: header.id } });
    const wrong = cutInput.parse({ ...cut, rolls: [{ ...cut.rolls[0], fabricRollId: ids[1] }] });
    await expect(recordCut(tx, actor, wrong)).rejects.toThrow("давальца");
    await recordCut(tx, actor, cut, new Map([[ids[0]!, "фото"]]));
    const movements = await tx.fabricMovement.findMany({ where: { cutBatchId: cut.id, orderId: cut.orderId } });
    expect(movements).toHaveLength(5);
    expect(movements.filter(m => m.photoUrl).map(m => m.movementType)).toEqual(["DEFECT"]);
    const roll = await tx.fabricRoll.findUniqueOrThrow({ where: { id: ids[0]! } });
    expect(roll.status).toBe("DEPLETED");
    expect(roll.qtyRemaining.isZero()).toBe(true);
  }));

it("при полном браке не создаёт пустую пачку и запрещает позднее сканирование родителя", () =>
  scenario(async (tx, { cut, actor, orderId }) => {
    await recordCut(tx, actor, cut);
    const parent = await tx.bundle.findFirstOrThrow({ where: { qtyCurrent: 2 } });
    const children = await splitBundle(tx, actor, { orderId, bundleId: parent.id, kind: "DEFECT", qty: 2 });
    expect(children).toHaveLength(0);
    expect(await tx.bundle.count()).toBe(2);
    await tx.workLog.create({ data: {
      tenantId: actor.tenantId, bundleId: parent.id, operationKey: "1", operationName: "Обработка",
      userId: actor.userId, qtyUnits: 2, rateRub: decimal("1"), totalRub: decimal("2"),
      scannedAt: new Date(), clientEventId: randomUUID(),
    } });
  }, "Пачка закрыта"));

it("дочерние пачки и годный остаток наследуют закрытую операцию без повторной оплаты", () =>
  scenario(async (tx, { cut, actor, orderId }) => {
    await recordCut(tx, actor, cut);
    const parent = await tx.bundle.findFirstOrThrow({ where: { qtyCurrent: 20 } });
    expect(parent.bundleCode).toBe("#Т-24-1");
    const saved = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    const { operationKey, name: operationName } = snapshotSchema.parse(saved.techSnapshotJson).operations[0]!;
    const log = {
      tenantId: actor.tenantId, bundleId: parent.id, operationKey, operationName, userId: actor.userId, qtyUnits: 20,
      rateRub: decimal("25.50"), totalRub: decimal("510"), scannedAt: new Date(), clientEventId: randomUUID(),
    };
    await tx.workLog.create({ data: log });
    await tx.bundle.update({ where: { id: parent.id }, data: { status: "IN_PROGRESS" } });
    const input = { orderId, bundleId: parent.id, kind: "SPLIT" as const, qty: 6 };
    const children = await splitBundle(tx, actor, input);
    expect(children).toHaveLength(2);
    await expect(splitBundle(tx, actor, input)).rejects.toThrow("количество");
    const [good] = await splitBundle(tx, actor, { orderId, bundleId: children[1]!, kind: "DEFECT", qty: 2 });
    const all = await tx.bundle.findMany({ orderBy: { bundleCode: "asc" }, include: { workLogs: true } });
    expect(all.map(row => row.qtyCurrent)).toEqual([0, 2, 6, 0, 12]);
    expect(all[2]?.parentBundleId).toBe(parent.id);
    expect(all[4]?.parentBundleId).toBe(children[1]);
    expect(new Set(all.map(row => row.qrToken)).size).toBe(5);
    for (const row of all.slice(2)) {
      expect(row.workLogs).toHaveLength(1);
      expect(row.workLogs[0]).toMatchObject({ operationKey, isInheritedFromSplit: true, qtyUnits: row.qtyInitial });
      expect(row.workLogs[0]?.totalRub.isZero()).toBe(true);
    }
    const sums = await tx.workLog.aggregate({ _sum: { totalRub: true } });
    expect(sums._sum.totalRub?.toFixed(2)).toBe("510.00");
    await expect(tx.workLog.create({ data: { ...log, bundleId: good!, clientEventId: randomUUID() } }))
      .rejects.toMatchObject({ code: "P2002" });
  }));
