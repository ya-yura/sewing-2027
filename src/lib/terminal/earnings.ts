import { Prisma, type PayrollAdjustmentType } from "@/generated/prisma/client";
import type { TenantDb } from "@/lib/db";
import type { Payment, Period } from "./types";

const Decimal = Prisma.Decimal;
const titles = { BONUS: "Премия", DEFECT: "Брак", ADVANCE: "Аванс", HOURLY: "Почасовая оплата" };
const day = 86400000;
const moscow = 3 * 3600000;

export function accountingDates(now: Date) {
  // periodDate — календарная дата в PostgreSQL, scannedAt — момент времени.
  const local = new Date(now.getTime() + moscow);
  const today = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const week = today - ((local.getUTCDay() + 6) % 7) * day;
  const month = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1);
  return { today, week, month };
}

export function adjustment(type: PayrollAdjustmentType, amount: Prisma.Decimal) {
  return type === "ADVANCE" || type === "DEFECT" ? amount.abs().negated() : amount;
}

export async function earnings(db: TenantDb, userId: string, now = new Date()): Promise<Period[]> {
  const { today, week, month } = accountingDates(now);
  const period = await db.payrollPeriod.findFirst({
    where: { startDate: { lte: new Date(today) }, endDate: { gte: new Date(today) } },
    orderBy: { startDate: "desc" }, select: { startDate: true },
  });
  const start = period?.startDate.getTime() ?? month;
  const earliest = Math.min(start, week);
  const [logs, adjustments] = await Promise.all([
    db.workLog.findMany({
      where: { userId, isInheritedFromSplit: false, scannedAt: { gte: new Date(earliest - moscow), lte: now } },
      select: { scannedAt: true, totalRub: true, bundleId: true, bundle: { select: { bundleCode: true } } },
      orderBy: { scannedAt: "desc" },
    }),
    db.payrollAdjustment.findMany({
      where: { userId, periodDate: { gte: new Date(earliest), lte: new Date(today) } },
      select: { type: true, reason: true, amountRub: true, periodDate: true },
      orderBy: { periodDate: "desc" },
    }),
  ]);

  function summary(label: string, since: number) {
    const groups = new Map<string, { name: string; sum: Prisma.Decimal; count: number }>();
    let total = new Decimal("0");
    for (const log of logs) {
      if (log.scannedAt.getTime() < since - moscow) continue;
      const item = groups.get(log.bundleId) ?? { name: log.bundle.bundleCode, sum: new Decimal("0"), count: 0 };
      item.sum = item.sum.plus(log.totalRub);
      item.count++;
      groups.set(log.bundleId, item);
      total = total.plus(log.totalRub);
    }
    const changes: Payment[] = [];
    for (const row of adjustments) {
      if (row.periodDate.getTime() < since) continue;
      const value = adjustment(row.type, row.amountRub);
      total = total.plus(value);
      changes.push({ name: titles[row.type], amount: value.toFixed(2), detail: row.reason });
    }
    return {
      label, total: total.toFixed(2), adjustments: changes,
      bundles: Array.from(groups.values(), item => ({
        name: item.name, amount: item.sum.toFixed(2), detail: "Операций — " + item.count,
      })),
    };
  }
  return [summary("Сегодня", today), summary("Неделя", week), summary("Месяц", start)];
}
