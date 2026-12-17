import { expect, it } from "vitest";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { permissions } from "@/lib/auth/rbac";
import { adjustmentInput, calculate, filter, presets, sumRows } from "@/lib/payroll/calc";
import { assertOpen } from "@/lib/payroll/period";
import type { Transaction } from "@/lib/db";
import { payslips, workbook } from "@/lib/payroll/export";

const range = { start: "2026-02-01", end: "2026-02-15" };

it("складывает начисления без потери копеек и вычитает брак с авансами", () => {
  const sums = calculate("9999999999.99", [
    { type: "BONUS", amountRub: "0.10" }, { type: "BONUS", amountRub: "0.20" },
    { type: "HOURLY", amountRub: "100.80" }, { type: "DEFECT", amountRub: "10.11" },
    { type: "ADVANCE", amountRub: "90.99" },
  ]);
  expect(sums).toEqual({ piece: "9999999999.99", BONUS: "0.30", HOURLY: "100.80", DEFECT: "-10.11",
    ADVANCE: "-90.99", total: "9999999999.99" });
  const debt = calculate("0", [{ type: "ADVANCE", amountRub: "0.19" }]);
  expect(debt.total).toBe("-0.19");
  expect(sumRows([sums, debt]).total).toBe("9999999999.80");
  expect(sumRows([]).total).toBe("0.00");
});

it("закрытые даты включают обе границы, пересекающийся период закрыть нельзя", async () => {
  const tx = { payrollPeriod: {
    findFirst: async ({ where }: { where: { status: string; startDate: { lte: Date }; endDate: { gte: Date } } }) =>
      where.status === "CLOSED" && new Date(range.start) <= where.startDate.lte && new Date(range.end) >= where.endDate.gte
        ? { id: "закрыт" } : null,
  } } as unknown as Transaction;
  for (const date of [range.start, range.end, "2026-02-10"]) {
    await expect(assertOpen(tx, date)).rejects.toMatchObject({ status: 409 });
  }
  await expect(assertOpen(tx, "2026-01-31", "2026-02-02")).rejects.toThrow("закрыт");
  await expect(assertOpen(tx, "2026-02-16", "2026-02-28")).resolves.toBeUndefined();
  expect(permissions("TECHNOLOGIST")).toMatchObject({ payroll: true, manageShop: false });
});

it("учитывает длину февраля, понедельник и московскую полночь", () => {
  const list = presets(new Date("2024-01-31T21:00:00Z"));
  expect(list[0]).toMatchObject({ start: "2024-01-29", end: "2024-02-04" });
  expect(list[2]).toMatchObject({ start: "2024-02-16", end: "2024-02-29" });
  expect(filter.safeParse({ ...range, end: "2026-01-31" }).success).toBe(false);
  const input = { userId: crypto.randomUUID(), periodDate: range.start, reason: "Простой", type: "HOURLY", amountRub: "0,25" };
  expect(adjustmentInput.parse(input).amountRub).toBe("0.25");
  for (const patch of [{ reason: " " }, { amountRub: "-1" }, { amountRub: "0" }, { amountRub: "0.001" }, { tenantId: crypto.randomUUID() }]) {
    expect(adjustmentInput.safeParse({ ...input, ...patch }).success).toBe(false);
  }
});

const rows = ["Анна", "Мария"].map(name => ({
  id: name, name, ...calculate("10.55", [{ type: "DEFECT", amountRub: "0.02" }]),
}));
const report = { employees: rows, rows, totals: sumRows(rows), closed: [] };

it("пишет числа, формулы с рассчитанным результатом и формат денег в XLSX", async () => {
  const zip = await JSZip.loadAsync(await workbook("Цех", range, report));
  const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  expect(xml).toContain('t="n"><v>10.55</v>');
  expect(xml).toContain('t="n"><v>-0.02</v>');
  expect(xml).toContain("<f>ROUND(SUM(B5:F5),2)</f><v>10.53</v>");
  expect(xml).toContain("<f>ROUND(SUM(G5:G6),2)</f><v>21.06</v>");
  expect(await zip.file("xl/styles.xml")!.async("string")).toContain("#,##0.00");
});

it("начинает каждый расчётный листок с новой страницы и переносит длинный список", async () => {
  const logs = Array.from({ length: 60 }, () => ({
    date: range.start, bundle: "Пачка № 1", operation: "Стачать плечи", qty: 3, rate: "1.25", amount: "3.75",
  }));
  const bytes = await payslips("Цех", range, report, new Map([["Анна", { logs, changes: [] }]]));
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(2);
});
