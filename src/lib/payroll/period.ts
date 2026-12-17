import type { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AccessError } from "@/lib/auth/http";
import { staff } from "@/lib/auth/rbac";
import type { Transaction } from "@/lib/db";
import type { Actor } from "@/lib/warehouse";
import { iso, type Range, type adjustmentInput } from "./calc";

function overlapping({ start, end }: Range) {
  return { status: "CLOSED" as const, startDate: { lte: new Date(end) }, endDate: { gte: new Date(start) } };
}

export async function closedDates(tx: Transaction, range: Range) {
  const periods = await tx.payrollPeriod.findMany({
    where: overlapping(range), orderBy: { startDate: "asc" }, select: { startDate: true, endDate: true },
  });
  return periods.map(row => ({ start: iso(row.startDate), end: iso(row.endDate) }));
}

export async function assertOpen(tx: Transaction, start: string, end = start) {
  const closed = await tx.payrollPeriod.findFirst({ where: overlapping({ start, end }), select: { id: true } });
  if (closed) throw new AccessError("Расчётный период закрыт. Изменения запрещены.", 409);
}

export async function closePeriod(tx: Transaction, actor: Actor, { start, end }: Range) {
  await assertOpen(tx, start, end);
  const dates = { tenantId: actor.tenantId, startDate: new Date(start), endDate: new Date(end) };
  const closed = { status: "CLOSED" as const, closedAt: new Date(), closedById: actor.userId };
  const period = await tx.payrollPeriod.upsert({
    where: { tenantId_startDate_endDate: dates }, update: closed, create: { ...dates, ...closed },
  });
  await tx.auditLog.create({ data: {
    tenantId: actor.tenantId, actorUserId: actor.userId, action: "PAYROLL_CLOSED",
    entityType: "PayrollPeriod", entityId: period.id, diffJson: { start, end },
  } });
}

export async function addAdjustment(tx: Transaction, actor: Actor, input: z.output<typeof adjustmentInput>) {
  await assertOpen(tx, input.periodDate);
  await tx.user.findUniqueOrThrow({ where: { id: input.userId, ...staff }, select: { id: true } });
  if (input.bundleId) await tx.bundle.findUniqueOrThrow({ where: { id: input.bundleId }, select: { id: true } });
  const row = await tx.payrollAdjustment.create({ data: {
    ...input, tenantId: actor.tenantId, createdById: actor.userId,
    amountRub: new Prisma.Decimal(input.amountRub), periodDate: new Date(input.periodDate),
  } });
  await audit(tx, actor, row, "PAYROLL_ADDED");
}

export async function removeAdjustment(tx: Transaction, actor: Actor, id: string) {
  const row = await tx.payrollAdjustment.findUniqueOrThrow({ where: { id } });
  await assertOpen(tx, iso(row.periodDate));
  await tx.payrollAdjustment.delete({ where: { id } });
  await audit(tx, actor, row, "PAYROLL_REMOVED");
}

async function audit(tx: Transaction, actor: Actor, row: Prisma.PayrollAdjustmentGetPayload<object>, action: string) {
  const { id, userId, bundleId, type, amountRub, reason, periodDate, createdById } = row;
  await tx.auditLog.create({ data: {
    tenantId: actor.tenantId, actorUserId: actor.userId, entityType: "PayrollAdjustment", entityId: id, action,
    diffJson: { userId, bundleId, type, reason, createdById, amountRub: amountRub.toFixed(2), periodDate: iso(periodDate) },
  } });
}
