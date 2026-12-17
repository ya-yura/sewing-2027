import type { Prisma } from "@/generated/prisma/client";
import type { Transaction } from "@/lib/db";
import { matrixSchema, snapshotSchema, totalUnits } from "@/lib/order-input";
import { moscowDate } from "@/lib/payroll/calc";
import { units } from "@/lib/production-input";

const select = {
  id: true, orderNumber: true, techSnapshotJson: true, matrixJson: true, deadlineAt: true,
  cutBatches: { select: { matrixFactJson: true } },
  bundles: { where: { qtyCurrent: { gt: 0 } }, select: { color: true, size: true, qtyCurrent: true, status: true,
    workLogs: { select: { operationKey: true } },
    _count: { select: { kizCodes: { where: { status: "VERIFIED" } } } },
  } },
} satisfies Prisma.OrderSelect;

export function progress(order: Prisma.OrderGetPayload<{ select: typeof select }>) {
  const snapshot = snapshotSchema.pick({ modelName: true, operations: true }).parse(order.techSnapshotJson);
  const plan = matrixSchema.parse(order.matrixJson);
  const key = (v: { color: string; size: string }) => JSON.stringify([v.color, v.size]);
  const variants = new Map(plan.map(row => [key(row), { qty: row.qty, cut: 0, sewn: 0, packed: 0, verified: 0 }]));
  const sewing = snapshot.operations.filter(op => op.stage === "SEWING");
  const required = sewing.filter(op => op.isRequired);
  const tasks = new Set((required.length ? required : sewing).map(op => op.operationKey));
  const steps = tasks.size || 1;
  for (const batch of order.cutBatches) {
    for (const row of matrixSchema.parse(batch.matrixFactJson)) {
      const current = variants.get(key(row));
      if (current) current.cut += row.qty;
    }
  }
  for (const bundle of order.bundles) {
    const current = variants.get(key(bundle));
    if (!current) continue;
    const passed = bundle.status === "QC_PASSED" || bundle.status === "PACKED";
    current.sewn += bundle.qtyCurrent * (passed ? steps : bundle.workLogs.filter(log => tasks.has(log.operationKey)).length);
    if (bundle.status === "PACKED") current.packed += bundle.qtyCurrent;
    current.verified += bundle._count.kizCodes;
  }
  const qty = totalUnits(plan);
  function percent(field: "cut" | "sewn" | "packed" | "verified", factor = 1) {
    let count = 0;
    for (const row of variants.values()) count += Math.min(row[field], row.qty * factor);
    return Math.floor(count * 100 / (qty * factor));
  }
  return { id: order.id, number: order.orderNumber, model: snapshot.modelName, deadline: moscowDate(order.deadlineAt),
    qty, cut: percent("cut"), sewn: percent("sewn", steps), packed: percent("packed"), verified: percent("verified") };
}

export async function orders(tx: Transaction, clientId: string, id?: string) {
  const list = await tx.order.findMany({ where: { clientId, id }, orderBy: { deadlineAt: "desc" }, select });
  return list.map(progress);
}

export async function stock(tx: Transaction, clientId: string) {
  const rolls = await tx.fabricRoll.findMany({ where: { clientId, qtyRemaining: { gt: "0" } },
    orderBy: [{ materialName: "asc" }, { color: "asc" }],
    select: { id: true, materialName: true, color: true, unit: true, lotNumber: true, qtyRemaining: true,
      m15Receipt: { select: { docNumber: true } } } });
  return rolls.map(row => ({ roll: row.id.slice(0, 8), material: row.materialName, color: row.color, lot: row.lotNumber,
    receipt: row.m15Receipt.docNumber, remaining: row.qtyRemaining.toFixed(3) + " " + units[row.unit] }));
}
