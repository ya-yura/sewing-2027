import Decimal from "decimal.js";
import { z } from "zod";
import { decimal, norm, operation, tags } from "./production-input";
import type { BundleStatus, OrderStatus } from "@/generated/prisma/enums";

export const workingStatuses: BundleStatus[] = ["CREATED", "IN_PROGRESS"];

export function canCut(status: OrderStatus) {
  return status === "DRAFT" || status === "IN_CUTTING" || status === "IN_SEWING";
}

const sorter = new Intl.Collator("ru", { numeric: true });
export function compareBundleCodes(a: { bundleCode: string }, b: { bundleCode: string }) {
  return sorter.compare(a.bundleCode, b.bundleCode);
}

export const snapshotSchema = z.object({
  modelName: z.string(), skuInternal: z.string(), sizes: tags, colors: tags,
  operations: z.array(operation.extend({
    operationKey: z.uuid(), seqOrder: z.int().positive(), normSeconds: z.int().positive().nullable(),
  })),
  norms: z.array(norm),
});
export type Snapshot = z.output<typeof snapshotSchema>;
export type Grid = Pick<Snapshot, "sizes" | "colors">;
export const matrixSchema = z.array(z.strictObject({
  color: z.string().min(1).max(50), size: z.string().min(1).max(50), qty: z.int().positive().max(1000000),
})).min(1).max(10000).refine(rows => totalUnits(rows) <= 2147483647);
export type Matrix = z.output<typeof matrixSchema>;

export function totalUnits(rows: { qty: number }[]): number {
  return rows.reduce((sum, row) => sum + row.qty, 0);
}

export function validMatrix(rows: Matrix, grid: Grid) {
  const keys = new Set<string>();
  for (const { color, size } of rows) {
    const key = JSON.stringify([color, size]);
    if (keys.has(key) || !grid.colors.includes(color) || !grid.sizes.includes(size)) return false;
    keys.add(key);
  }
  return true;
}

export const orderInput = z.strictObject({
  clientId: z.uuid(), modelId: z.uuid(), orderNumber: z.string().trim().min(1).max(80),
  deadline: z.iso.date(), contractPriceUnit: decimal(2, true), matrix: matrixSchema,
});

export const movementNames = {
  CUT: "Настил", RETURN_REST: "Мерный лоскут", WASTE_NORM: "Отходы по норме",
  WASTE_OVER: "Сверх нормы", DEFECT: "Брак ткани",
};
export const movementKeys = Object.keys(movementNames) as (keyof typeof movementNames)[];
const amount = decimal(3, true);
export const cutRoll = z.strictObject({
  fabricRollId: z.uuid(), CUT: amount, RETURN_REST: amount, WASTE_NORM: amount, WASTE_OVER: amount, DEFECT: amount,
});
export type CutRoll = z.output<typeof cutRoll>;

export function netFabric(row: CutRoll) {
  return new Decimal(row.CUT).minus(row.RETURN_REST).plus(row.WASTE_NORM).plus(row.WASTE_OVER).plus(row.DEFECT);
}

export const cutInput = z.strictObject({
  id: z.uuid(), orderId: z.uuid(), cutDate: z.iso.date(), bundleSize: z.int().min(1).max(1000000),
  matrix: matrixSchema, rolls: z.array(cutRoll).min(1).max(100),
}).refine(input => new Set(input.rolls.map(row => row.fabricRollId)).size === input.rolls.length);

export const splitInput = z.strictObject({
  orderId: z.uuid(), bundleId: z.uuid(), kind: z.enum(["DEFECT", "SPLIT"]),
  qty: z.string().regex(/^[1-9]\d{0,6}$/).transform(Number),
});

export function childQuantities(total: number, qty: number, kind: "DEFECT" | "SPLIT") {
  if (!Number.isInteger(qty) || qty < 1 || qty > total || (qty === total && kind === "SPLIT")) return null;
  if (kind === "SPLIT") return [qty, total - qty];
  return qty === total ? [] : [total - qty];
}

export function bundleCount(matrix: Matrix, bundleSize: number) {
  return matrix.reduce((sum, row) => sum + Math.ceil(row.qty / bundleSize), 0);
}

export const orderStatuses = {
  DRAFT: "План", IN_CUTTING: "В раскрое", IN_SEWING: "В пошиве", IN_PACKING: "На упаковке",
  COMPLETED: "Завершён", SHIPPED: "Отгружен",
};
export const bundleStatuses = {
  CREATED: "Создана", IN_PROGRESS: "В работе", SPLIT: "Разделена", WRITTEN_OFF: "Списана",
  QC_PASSED: "ОТК пройден", PACKED: "Упакована",
};
