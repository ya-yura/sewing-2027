import { randomUUID } from "node:crypto";
import { milestones } from "./telegram/events";
import type { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AccessError } from "./auth/http";
import type { Transaction } from "./db";
import { loadModel } from "./models";
import {
  bundleCount, canCut, childQuantities, movementKeys, netFabric, snapshotSchema, totalUnits, validMatrix,
  workingStatuses, type cutInput, type Matrix, type orderInput, type splitInput,
} from "./order-input";
import { debitRoll, type Actor } from "./warehouse";

export async function createOrder(tx: Transaction, tenantId: string, input: z.output<typeof orderInput>) {
  const { clientId, modelId, orderNumber, deadline, contractPriceUnit, matrix } = input;
  const { data: model } = await loadModel(tx, modelId);
  if (model.clientId !== clientId) throw new AccessError("Модель принадлежит другому заказчику.");
  if (!validMatrix(matrix, model)) throw new AccessError("Проверьте цвета и размеры модели.");
  const techSnapshotJson = snapshotSchema.parse({
    modelName: model.name, skuInternal: model.skuInternal, sizes: model.sizes, colors: model.colors, norms: model.norms,
    operations: model.operations.map(({ id, normSeconds, ...operation }, index) => ({
      ...operation, operationKey: id, seqOrder: index + 1, normSeconds: normSeconds ? Number(normSeconds) : null,
    })),
  });
  return tx.order.create({ data: {
    tenantId, clientId, modelId, orderNumber, deadlineAt: new Date(deadline + "T23:59:59.999+03:00"),
    contractPriceUnit: new Prisma.Decimal(contractPriceUnit), matrixJson: matrix, techSnapshotJson,
  }, select: { id: true } });
}

export function bundleParts(matrix: Matrix, bundleSize: number) {
  if (!Number.isInteger(bundleSize) || bundleSize <= 0 || bundleCount(matrix, bundleSize) > 5000) {
    throw new AccessError("Задайте кратность так, чтобы в акте было до 5000 пачек.");
  }
  return matrix.flatMap(({ color, size, qty }) =>
    Array.from({ length: Math.ceil(qty / bundleSize) }, (_, index) => ({
      color, size, qty: Math.min(bundleSize, qty - index * bundleSize),
    })));
}

type BatchRef = { tenantId: string; orderId: string; cutBatchId: string; parentBundleId?: string };

async function makeBundles(tx: Transaction, ref: BatchRef, parts: Matrix, inProgress = false) {
  if (!parts.length) return [];
  // Уникальная сквозная последовательность для актов и всех поколений дочерних пачек.
  const { bundleSequence, orderNumber } = await tx.order.update({
    where: { id: ref.orderId }, data: { bundleSequence: { increment: parts.length } },
    select: { bundleSequence: true, orderNumber: true },
  });
  const first = bundleSequence - parts.length + 1;
  const rows = parts.map(({ color, size, qty }, i) => ({
    ...ref, id: randomUUID(), color, size, qtyInitial: qty, qtyCurrent: qty,
    bundleCode: "#" + orderNumber + "-" + (first + i), qrToken: randomUUID(),
    status: inProgress ? "IN_PROGRESS" as const : "CREATED" as const,
  }));
  await tx.bundle.createMany({ data: rows });
  return rows;
}

export async function recordCut(tx: Transaction, actor: Actor, input: z.output<typeof cutInput>,
  photos: ReadonlyMap<string, string> = new Map()) {
  const { orderId, id: cutBatchId, cutDate, matrix, rolls, bundleSize } = input;
  const { tenantId, userId } = actor;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId }, select: { clientId: true, techSnapshotJson: true, status: true },
  });
  if (!canCut(order.status)) throw new AccessError("Раскрой заказа завершён.", 409);
  const snapshot = snapshotSchema.parse(order.techSnapshotJson);
  if (!validMatrix(matrix, snapshot)) throw new AccessError("Цвет или размер не соответствует снимку заказа.");
  const parts = bundleParts(matrix, bundleSize);
  if (!rolls.some(row => new Prisma.Decimal(row.CUT).gt(row.RETURN_REST))) {
    throw new AccessError("Укажите расход на настил за вычетом мерного лоскута.");
  }
  const stock = await tx.fabricRoll.findMany({
    where: { clientId: order.clientId, id: { in: rolls.map(r => r.fabricRollId) } },
    select: { id: true, clientId: true, qtyRemaining: true },
  });
  if (stock.length !== rolls.length) throw new AccessError("Выберите рулоны давальца этого заказа.", 409);
  const byId = new Map(stock.map(row => [row.id, row]));
  await tx.cutBatch.create({ data: {
    tenantId, id: cutBatchId, orderId, cutterId: userId, cutDate: new Date(cutDate),
    matrixFactJson: matrix, totalUnitsCut: totalUnits(matrix),
  } });
  const movements: Prisma.FabricMovementCreateManyInput[] = [];
  for (const row of [...rolls].sort((a, b) => a.fabricRollId.localeCompare(b.fabricRollId))) {
    const roll = byId.get(row.fabricRollId)!;
    const net = netFabric(row);
    if (new Prisma.Decimal(row.RETURN_REST).gt(row.CUT) || !net.gt("0")) {
      throw new AccessError("Лоскут не может превышать настил. Расход с рулона должен быть положительным.");
    }
    if (roll.qtyRemaining.lt(row.CUT)) throw new AccessError("На рулоне недостаточно ткани для настила.", 409);
    await debitRoll(tx, roll, new Prisma.Decimal(net.toFixed(3)), "CUT");
    for (const movementType of movementKeys) {
      const qty = new Prisma.Decimal(row[movementType]);
      if (qty.isZero()) continue;
      movements.push({
        tenantId, fabricRollId: roll.id, orderId, cutBatchId, createdById: userId, movementType, qty,
        photoUrl: movementType === "DEFECT" ? photos.get(roll.id) : null,
      });
    }
  }
  await tx.fabricMovement.createMany({ data: movements });
  await makeBundles(tx, { tenantId, orderId, cutBatchId }, parts);
  if (order.status === "DRAFT") await tx.order.update({ where: { id: orderId }, data: { status: "IN_CUTTING" } });
  await milestones(tx, tenantId, order.clientId, orderId, "cut");
  return { id: cutBatchId, count: parts.length };
}

export async function splitBundle(tx: Transaction, actor: Actor, input: z.output<typeof splitInput>) {
  const { orderId, bundleId, kind, qty } = input;
  const { tenantId, userId } = actor;
  const parent = await tx.bundle.findUniqueOrThrow({
    where: { id: bundleId, orderId },
    select: { cutBatchId: true, color: true, size: true, qtyCurrent: true, status: true },
  });
  const pieces = childQuantities(parent.qtyCurrent, qty, kind);
  if (!pieces) throw new AccessError("Проверьте количество изделий для разделения или списания.");
  const claimed = await tx.bundle.updateMany({
    where: { id: bundleId, orderId, qtyCurrent: parent.qtyCurrent, status: { in: workingStatuses } },
    data: { qtyCurrent: 0, status: kind === "DEFECT" ? "WRITTEN_OFF" : "SPLIT" },
  });
  if (!claimed.count) throw new AccessError("Эту пачку уже нельзя разделить.", 409);
  // При READ COMMITTED после захвата родителя видим и сканирования, завершившиеся во время ожидания.
  const logs = await tx.workLog.findMany({
    where: { bundleId }, select: { operationKey: true, operationName: true, userId: true, rateRub: true, scannedAt: true },
  });
  const children = await makeBundles(tx, { tenantId, orderId, cutBatchId: parent.cutBatchId, parentBundleId: bundleId },
    pieces.map(qty => ({ color: parent.color, size: parent.size, qty })), parent.status === "IN_PROGRESS" || !!logs.length);
  if (logs.length && children.length) await tx.workLog.createMany({
    data: children.flatMap(child => logs.map(log => ({
      ...log, tenantId, bundleId: child.id, qtyUnits: child.qtyCurrent, clientEventId: randomUUID(),
      totalRub: new Prisma.Decimal("0"), isInheritedFromSplit: true,
    }))),
  });
  await tx.auditLog.create({ data: {
    tenantId, actorUserId: userId, entityType: "Bundle", entityId: bundleId,
    action: kind === "DEFECT" ? "BUNDLE_DEFECT" : "BUNDLE_SPLIT",
    diffJson: { qty, before: parent.qtyCurrent, children: children.map(child => child.id) },
  } });
  return children.map(child => child.id);
}
