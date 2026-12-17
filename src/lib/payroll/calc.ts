import Decimal from "decimal.js";
import { z } from "zod";
import { decimal } from "@/lib/production-input";
import type { PayrollAdjustmentType } from "@/generated/prisma/enums";

export const labels = {
  HOURLY: "Повременная доплата", BONUS: "Премия", DEFECT: "Брак", ADVANCE: "Аванс",
} satisfies Record<PayrollAdjustmentType, string>;
export const types = Object.keys(labels) as PayrollAdjustmentType[];
export const columns = ["piece", ...types, "total"] as const;
export type Amounts = Record<typeof columns[number], string>;
export const headings = {
  piece: "Сдельно", HOURLY: "Повременно", BONUS: "Премии", DEFECT: "Брак", ADVANCE: "Авансы", total: "К выплате",
} satisfies Amounts;

export const day = 86400000;
export const moscow = 3 * 3600000;
export const iso = (date: Date) => date.toISOString().slice(0, 10);
export const moscowDate = (date: Date) => iso(new Date(date.getTime() + moscow));
export const displayDate = (date: string) => date.split("-").reverse().join(".");
export const rub = (value: string) => value.replace(/\B(?=(\d{3})+\.)/g, " ").replace(".", ",");

export function accountingDates(now: Date) {
  const local = new Date(now.getTime() + moscow);
  const today = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const week = today - ((local.getUTCDay() + 6) % 7) * day;
  const month = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1);
  return { today, week, month };
}

export function presets(now: Date) {
  const { week, month } = accountingDates(now);
  const first = new Date(month);
  const last = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0);
  return [
    { title: "Неделя", start: iso(new Date(week)), end: iso(new Date(week + 6 * day)) },
    { title: "Аванс 1–15", start: iso(first), end: iso(new Date(month + 14 * day)) },
    { title: "Окончательный 16–31", start: iso(new Date(month + 15 * day)), end: iso(new Date(last)) },
  ];
}

const calendarDate = z.iso.date().refine(value => value >= "0001-01-01");
const dates = z.strictObject({ start: calendarDate, end: calendarDate });
export type Range = z.infer<typeof dates>;
const ordered = ({ start, end }: Range) => start <= end;
export const interval = dates.refine(ordered);
export const filter = dates.extend({ userId: z.uuid().optional() }).refine(ordered);
export type Filter = z.infer<typeof filter>;
export const adjustmentInput = z.strictObject({
  userId: z.uuid(), type: z.enum(types), periodDate: calendarDate, amountRub: decimal(2),
  reason: z.string().trim().min(1).max(500), bundleId: z.uuid().optional(),
});

export function isClosed(date: string, closed: Range[]) {
  return closed.some(range => range.start <= date && date <= range.end);
}

export function signedAmount(type: PayrollAdjustmentType, amount: Decimal) {
  return type === "ADVANCE" || type === "DEFECT" ? amount.abs().negated() : amount;
}

const money = (value: Decimal) => value.toFixed(2, Decimal.ROUND_HALF_UP);
type Change = { type: PayrollAdjustmentType; amountRub: string };
export function calculate(piece: string, changes: Change[]): Amounts {
  const sums = { HOURLY: new Decimal("0"), BONUS: new Decimal("0"), ADVANCE: new Decimal("0"), DEFECT: new Decimal("0") };
  let total = new Decimal(piece);
  for (const { type, amountRub } of changes) {
    const value = signedAmount(type, new Decimal(amountRub));
    sums[type] = sums[type].plus(value);
    total = total.plus(value);
  }
  return {
    piece: money(new Decimal(piece)), HOURLY: money(sums.HOURLY), BONUS: money(sums.BONUS),
    DEFECT: money(sums.DEFECT), ADVANCE: money(sums.ADVANCE), total: money(total),
  };
}

export function sumRows(rows: Amounts[]) {
  const result = calculate("0", []);
  for (const key of columns) {
    result[key] = money(rows.reduce((sum, row) => sum.plus(row[key]), new Decimal("0")));
  }
  return result;
}

export type Employee = { id: string; name: string };
export type PayrollRow = Employee & Amounts;
export type Detail = {
  logs: { date: string; bundle: string; operation: string; qty: number; rate: string; amount: string }[];
  changes: { id: string; date: string; bundle?: string; type: PayrollAdjustmentType; reason: string; amount: string }[];
};
