import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getTenantPrisma } from "@/lib/db";

export async function sewingShop() {
  const tenantId = randomUUID();
  const db = getTenantPrisma(tenantId);
  const tenant = await db.tenant.create({ data: { id: tenantId, name: "Тест терминала", inn: "0000000000" } });
  const worker = await db.user.create({ data: { tenantId, fullName: "Анна Кузнецова", role: "SEAMSTRESS" } });
  const other = await db.user.create({ data: { tenantId, fullName: "Мария Соколова", role: "SEAMSTRESS" } });
  const cutter = await db.user.create({ data: { tenantId, fullName: "Закройщик", role: "CUTTER" } });
  const { id: clientId } = await db.client.create({ data: { tenantId, name: "Заказчик" } });
  const sizes = ["S"], colors = ["Мята"];
  const { id: modelId } = await db.model.create({ data: { tenantId, clientId, name: "Блуза", skuInternal: "Б-1",
    sizesJson: sizes, colorsJson: colors } });
  const operations = ["Стачать плечи", "Обработать горловину", "Втачать рукава", "Подшить низ"].map((name, i) => ({
    name, operationKey: randomUUID(), seqOrder: i + 1, equipment: "Оверлок", rateRub: "10.50",
    normSeconds: null, isRequired: true, stage: "SEWING",
  }));
  const matrix = [{ color: "Мята", size: "S", qty: 100 }];
  const { id: orderId } = await db.order.create({ data: { tenantId, clientId, modelId, orderNumber: "Б-15",
    contractPriceUnit: new Prisma.Decimal("99.50"), deadlineAt: new Date(), matrixJson: matrix,
    techSnapshotJson: { modelName: "Блуза", skuInternal: "Б-1", sizes, colors, operations, norms: [] } } });
  const { id: cutBatchId } = await db.cutBatch.create({ data: { tenantId, orderId, cutterId: cutter.id,
    cutDate: new Date(), totalUnitsCut: 100, matrixFactJson: matrix } });
  const bundle = (seq: number) => db.bundle.create({ data: { tenantId, orderId, cutBatchId,
    bundleCode: "#Б-15-" + seq, color: "Мята", size: "S", qtyCurrent: 20, qtyInitial: 20 } });
  async function cleanup() {
    await db.payrollAdjustment.deleteMany();
    await db.payrollPeriod.deleteMany();
    await db.workLog.deleteMany();
    await db.bundle.deleteMany();
    await db.cutBatch.deleteMany();
    await db.order.deleteMany();
    await db.model.deleteMany();
    await db.client.deleteMany();
    await db.user.deleteMany();
    await db.tenant.deleteMany();
  }
  return { db, tenant, worker, other, cutter, bundle, keys: operations.map(op => op.operationKey), cleanup };
}
