import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { getSystemPrisma, getTenantPrisma, type Transaction } from "@/lib/db";
import { loadModel, saveModel } from "@/lib/models";
import { modelInput, movementInput, receiptInput } from "@/lib/production-input";
import { issue, receive } from "@/lib/warehouse";

afterAll(() => getSystemPrisma().$disconnect());

type Fixture = { tenantId: string; userId: string; clientId: string };
async function scenario(run: (tx: Transaction, fixture: Fixture) => Promise<void>) {
  const tenantId = randomUUID();
  const rollback = new Error("Откат теста");
  await expect(getTenantPrisma(tenantId).$transaction(async tx => {
    await tx.tenant.create({ data: { name: "Проверка склада", inn: "0000000000" } });
    const { id: userId } = await tx.user.create({ data: { tenantId, role: "OWNER", fullName: "Мастер" } });
    const { id: clientId } = await tx.client.create({ data: { tenantId, name: "Бренд А" } });
    await run(tx, { userId, tenantId, clientId });
    throw rollback;
  }, { isolationLevel: "Serializable" })).rejects.toBe(rollback);
}

async function order(tx: Transaction, tenantId: string, clientId: string) {
  const { id: modelId } = await tx.model.create({
    data: { tenantId, clientId, name: "Худи", skuInternal: clientId, sizesJson: ["S"], colorsJson: ["Синий"] },
  });
  return tx.order.create({ data: {
    tenantId, clientId, modelId, orderNumber: clientId, deadlineAt: new Date(),
    contractPriceUnit: new Prisma.Decimal("250.00"), matrixJson: {}, techSnapshotJson: [],
  } });
}

it("принимает по промеру, списывает только своему заказчику и не уводит остаток в минус", () =>
  scenario(async (tx, actor) => {
    const { tenantId, clientId } = actor;
    const roll = { materialName: "Футер", color: "Синий", lotNumber: "К-1", qtyDoc: "8", qtyFact: "7,999", widthCm: "150" };
    const receipt = await receive(tx, actor, receiptInput.parse({
      clientId, docNumber: "24", docDate: "2026-12-16", contractRef: "Подряд 1",
      rolls: [{ ...roll, unit: "M" }, { ...roll, unit: "KG" }],
    }));
    const rows = await tx.fabricRoll.findMany({ where: { m15ReceiptId: receipt.id }, include: { movements: true } });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.qtyRemaining.toFixed(3)).toBe("7.999");
      expect(row.movements).toHaveLength(1);
      expect(row.movements[0]?.movementType).toBe("RECEIPT");
      expect(row.movements[0]?.qty.equals(row.qtyFact)).toBe(true);
    }
    const fabricRollId = rows[0]!.id;
    const other = await tx.client.create({ data: { tenantId, name: "Бренд Б" } });
    const wrong = await order(tx, tenantId, other.id);
    const own = await order(tx, tenantId, clientId);
    const cut = { movementType: "CUT", fabricRollId, qty: "7.998" };
    const state = () => tx.fabricRoll.findUniqueOrThrow({ where: { id: fabricRollId }, include: { movements: true } });
    await expect(issue(tx, actor, movementInput.parse({ ...cut, orderId: wrong.id }))).rejects.toThrow("давальца");
    expect((await state()).movements).toHaveLength(1);
    await issue(tx, actor, movementInput.parse({ ...cut, orderId: own.id }));
    const partial = await state();
    expect(partial.qtyRemaining.toFixed(3)).toBe("0.001");
    expect(partial.status).toBe("PARTIAL");
    expect(partial.movements.find(m => m.movementType === "CUT")?.orderId).toBe(own.id);
    const giveBack = { movementType: "RETURN_CLIENT", fabricRollId };
    await expect(issue(tx, actor, movementInput.parse({ ...giveBack, qty: "0.002" }))).rejects.toThrow("недостаточно");
    expect((await state()).movements).toHaveLength(2);
    await issue(tx, actor, movementInput.parse({ ...giveBack, qty: "0.001" }));
    const returned = await state();
    expect(returned.qtyRemaining.isZero()).toBe(true);
    expect(returned.status).toBe("RETURNED");
    expect(returned.movements).toHaveLength(3);
    expect(returned.movements.find(m => m.movementType === "RETURN_CLIENT")?.orderId).toBeNull();
  }));

it("откатывает пересчёт остатка при ошибке создания движения", async () => {
  const tenantId = randomUUID();
  const db = getTenantPrisma(tenantId);
  try {
    await db.tenant.create({ data: { name: "Проверка отката", inn: "0000000000" } });
    const { id: clientId } = await db.client.create({ data: { tenantId, name: "Бренд" } });
    const receipt = await db.m15Receipt.create({ data: { tenantId, clientId, docNumber: "1", docDate: new Date() } });
    const qty = new Prisma.Decimal("2.500");
    const roll = await db.fabricRoll.create({ data: {
      tenantId, clientId, m15ReceiptId: receipt.id, materialName: "Лён", color: "Белый",
      qtyDoc: qty, qtyFact: qty, qtyRemaining: qty, unit: "M",
    } });
    const input = movementInput.parse({ movementType: "RETURN_CLIENT", fabricRollId: roll.id, qty: "1" });
    await expect(db.$transaction(tx => issue(tx, { tenantId, userId: randomUUID() }, input))).rejects.toMatchObject({ code: "P2003" });
    const saved = await db.fabricRoll.findUniqueOrThrow({ where: { id: roll.id } });
    expect(saved.qtyRemaining.equals(qty)).toBe(true);
    expect(saved.status).toBe("IN_STOCK");
    expect(await db.fabricMovement.count()).toBe(0);
  } finally {
    await db.fabricRoll.deleteMany({});
    await db.m15Receipt.deleteMany({});
    await db.client.deleteMany({});
    await db.tenant.deleteMany({});
  }
});

it("переставляет операции, хранит нормы по размерам и отклоняет устаревшие правки", () =>
  scenario(async (tx, { tenantId, clientId }) => {
    const op = { equipment: "Утюг", rateRub: "12,34", normSeconds: "70", isRequired: false, stage: "FINISHING" };
    const input = modelInput.parse({
      clientId, skuInternal: "ТОП-1", name: "Топ", sizes: ["S"], colors: ["Мята"], removePhoto: false,
      norms: [{ size: "S", kind: "TRIM", material: "Пуговица", unit: "PCS", qty: "2" }],
      operations: [{ ...op, name: "А" }, { ...op, name: "Б" }],
    });
    const { id } = await saveModel(tx, tenantId, input);
    const { data } = await loadModel(tx, id);
    expect(data.norms[0]?.qty).toBe("2.000");
    expect(data.operations[0]?.rateRub).toBe("12.34");
    const edit = { ...input, id, version: data.version, operations: [...data.operations].reverse() };
    await saveModel(tx, tenantId, edit);
    expect((await loadModel(tx, id)).data.operations).toEqual(edit.operations);
    await expect(saveModel(tx, tenantId, edit)).rejects.toThrow("изменилась");
  }));
