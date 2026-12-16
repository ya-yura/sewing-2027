import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { getTenantPrisma, getSystemPrisma } from "@/lib/db";

afterAll(() => getSystemPrisma().$disconnect());

const zero = new Prisma.Decimal("0");
const negative = new Prisma.Decimal("-1");

type TenantClient = ReturnType<typeof getTenantPrisma>;
type TenantTx = Parameters<Parameters<TenantClient["$transaction"]>[0]>[0];
type Fixture = { tenantId: string; clientId: string; userId: string };

// Откатываем тестовые данные, даже если ограничение пропало.
async function checkConstraint(
  message: string,
  violate: (tx: TenantTx, fixture: Fixture) => Promise<unknown>,
) {
  const tenantId = randomUUID();
  const db = getTenantPrisma(tenantId);
  await expect(db.$transaction(async tx => {
    await tx.tenant.create({ data: { name: "Цех для проверки", inn: "0000000000" } });
    const { id: clientId } = await tx.client.create({ data: { tenantId, name: "Заказчик" } });
    const { id: userId } = await tx.user.create({ data: { tenantId, fullName: "Закройщик", role: "CUTTER" } });
    await violate(tx, { tenantId, clientId, userId });
    throw new Error("База допустила нарушение ограничения.");
  })).rejects.toThrow(message);
}

function createModel(tx: TenantTx, { tenantId, clientId }: Fixture) {
  return tx.model.create({
    data: { tenantId, clientId, skuInternal: "Т-1", name: "Топ", sizesJson: [], colorsJson: [] },
  });
}

async function createRoll(tx: TenantTx, { tenantId, clientId }: Fixture, qtyRemaining: Prisma.Decimal) {
  const { id: m15ReceiptId } = await tx.m15Receipt.create({
    data: { tenantId, clientId, docNumber: "1", docDate: new Date() },
  });
  const qty = new Prisma.Decimal("1.250");
  return tx.fabricRoll.create({
    data: {
      tenantId, clientId, m15ReceiptId, materialName: "Лён", color: "Белый", unit: "M",
      qtyDoc: qty, qtyFact: qty, qtyRemaining,
    },
  });
}

it("PostgreSQL отклоняет отрицательный остаток рулона", () =>
  checkConstraint("fabric_rolls_remaining_nonnegative", (tx, fixture) => createRoll(tx, fixture, negative)));

it("PostgreSQL отклоняет отрицательную расценку", () =>
  checkConstraint("tech_operations_rate_nonnegative", async (tx, fixture) => {
    const { id: modelId } = await createModel(tx, fixture);
    return tx.techOperation.create({
      data: { tenantId: fixture.tenantId, modelId, name: "Обработка", seqOrder: 1, stage: "SEWING", rateRub: negative },
    });
  }));

it("PostgreSQL отклоняет отрицательное количество в пачке", () =>
  checkConstraint("bundles_current_nonnegative", async (tx, fixture) => {
    const { tenantId, clientId, userId } = fixture;
    const { id: modelId } = await createModel(tx, fixture);
    const { id: orderId } = await tx.order.create({
      data: {
        tenantId, clientId, modelId, orderNumber: "1", deadlineAt: new Date(),
        contractPriceUnit: zero, matrixJson: {}, techSnapshotJson: [],
      },
    });
    const { id: cutBatchId } = await tx.cutBatch.create({
      data: { tenantId, orderId, cutterId: userId, cutDate: new Date(), totalUnitsCut: 1, matrixFactJson: {} },
    });
    return tx.bundle.create({
      data: { tenantId, orderId, cutBatchId, bundleCode: "1", color: "Белый", size: "42", qtyInitial: 1, qtyCurrent: -1 },
    });
  }));

it.each(["update", "delete"])("журнал движений запрещает %s", operation =>
  checkConstraint("Журнал движений ткани", async (tx, fixture) => {
    const { tenantId, userId } = fixture;
    const { id: fabricRollId, qtyFact: qty } = await createRoll(tx, fixture, new Prisma.Decimal("1.250"));
    const { id } = await tx.fabricMovement.create({
      data: { tenantId, fabricRollId, createdById: userId, movementType: "RECEIPT", qty },
    });
    return operation === "update"
      ? tx.fabricMovement.update({ where: { id }, data: { qty: zero } })
      : tx.fabricMovement.delete({ where: { id } });
  }));
