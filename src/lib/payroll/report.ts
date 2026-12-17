import { staff } from "@/lib/auth/rbac";
import type { Transaction } from "@/lib/db";
import { calculate, day, iso, moscow, moscowDate, signedAmount, sumRows, type Detail, type Filter, type PayrollRow } from "./calc";
import { closedDates } from "./period";

export function payrollWhere({ start, end, userId }: Filter) {
  const from = new Date(start);
  const to = new Date(end);
  return {
    work: { userId, isInheritedFromSplit: false, scannedAt: {
      gte: new Date(from.getTime() - moscow), lt: new Date(to.getTime() + day - moscow),
    } },
    changes: { userId, periodDate: { gte: from, lte: to } },
  };
}

export async function statement(tx: Transaction, filter: Filter, mode: "screen" | "export" = "screen") {
  const { work, changes } = payrollWhere(filter);
  const staffRows = await tx.user.findMany({
    where: { ...staff, id: mode === "export" ? filter.userId : undefined },
    select: { id: true, fullName: true, employeeNumber: true },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
  });
  const employees = staffRows.map(({ id, fullName, employeeNumber }) =>
    ({ id, name: fullName + (employeeNumber ? " · " + employeeNumber : "") }));
  const logs = await tx.workLog.groupBy({ by: ["userId"], where: work, _sum: { totalRub: true } });
  const amounts = new Map(logs.map(row => [row.userId, row._sum.totalRub!.toFixed(2)]));
  const sums = await tx.payrollAdjustment.groupBy({
    by: ["userId", "type"], where: changes, _sum: { amountRub: true },
  });
  const grouped = Map.groupBy(sums, row => row.userId);
  const rows: PayrollRow[] = employees.filter(row => !filter.userId || row.id === filter.userId).map(employee => ({
    ...employee, ...calculate(amounts.get(employee.id) ?? "0", (grouped.get(employee.id) ?? []).map(row =>
      ({ type: row.type, amountRub: row._sum.amountRub!.toFixed(2) }))),
  }));
  const closed = mode === "screen" ? await closedDates(tx, filter) : [];
  return { employees, rows, totals: sumRows(rows), closed };
}

const bundle = { select: { bundleCode: true, order: { select: { orderNumber: true } } } };
const label = (item: { bundleCode: string; order: { orderNumber: string } }) =>
  item.bundleCode + " · заказ " + item.order.orderNumber;

export async function breakdown(tx: Transaction, filter: Filter) {
  const { work, changes } = payrollWhere(filter);
  const details = new Map<string, Detail>();
  function person(id: string) {
    const current = details.get(id);
    if (current) return current;
    const value: Detail = { logs: [], changes: [] };
    details.set(id, value);
    return value;
  }
  const logs = await tx.workLog.findMany({
    where: work, orderBy: [{ scannedAt: "asc" }, { id: "asc" }],
    select: { userId: true, scannedAt: true, operationName: true, qtyUnits: true, rateRub: true, totalRub: true, bundle },
  });
  for (const row of logs) person(row.userId).logs.push({
    date: moscowDate(row.scannedAt), bundle: label(row.bundle), operation: row.operationName,
    qty: row.qtyUnits, rate: row.rateRub.toFixed(2), amount: row.totalRub.toFixed(2),
  });
  const adjustments = await tx.payrollAdjustment.findMany({
    where: changes, orderBy: [{ periodDate: "asc" }, { id: "asc" }],
    select: { id: true, userId: true, type: true, reason: true, periodDate: true, amountRub: true, bundle },
  });
  for (const row of adjustments) person(row.userId).changes.push({
    id: row.id, date: iso(row.periodDate), type: row.type, reason: row.reason,
    bundle: row.bundle ? label(row.bundle) : undefined, amount: signedAmount(row.type, row.amountRub).toFixed(2),
  });
  return details;
}

export type Statement = Awaited<ReturnType<typeof statement>>;
