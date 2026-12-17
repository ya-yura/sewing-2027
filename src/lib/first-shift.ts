import { Prisma } from "@/generated/prisma/client";
import type { TenantDb } from "./db";

// Каждый пункт отражает факт работы цеха, в том числе работу другой смены.
export async function firstShift(db: TenantDb) {
  const select = { id: true } as const;
  const [staff, client, model, fabric, order, bundle, scan] = await Promise.all([
    db.user.findFirst({ select, where: { role: "SEAMSTRESS", isActive: true } }),
    db.client.findFirst({ select }),
    db.model.findFirst({ select, where: { operations: { some: {} } } }),
    db.fabricRoll.findFirst({ select }),
    db.order.findFirst({ select, where: { techSnapshotJson: { path: ["operations", "0"], not: Prisma.AnyNull } } }),
    db.bundle.findFirst({ select }),
    db.workLog.findFirst({ select, where: { isInheritedFromSplit: false } }),
  ]);
  return { staff: !!staff, client: !!client, model: !!model, stock: !!fabric, order: !!order, cut: !!bundle, scan: !!scan };
}
