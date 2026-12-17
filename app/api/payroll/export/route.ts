import { z } from "zod";
import { checkAccess, endpoint, AccessError } from "@/lib/auth/http";
import { filter } from "@/lib/payroll/calc";
import { breakdown, statement } from "@/lib/payroll/report";
import { payslips, workbook } from "@/lib/payroll/export";

export const GET = endpoint(async request => {
  const { db, shop } = await checkAccess("payroll");
  const { format, ...params } = Object.fromEntries(new URL(request.url).searchParams);
  const pdf = z.enum(["pdf", "xlsx"]).parse(format) === "pdf";
  const query = filter.parse(params);
  const { report, details } = await db.$transaction(async tx => ({
    report: await statement(tx, query, "export"), details: pdf ? await breakdown(tx, query) : null,
  }), { isolationLevel: "RepeatableRead", timeout: 30000 });
  if (!report.rows.length) throw new AccessError("Нет сотрудников для выгрузки.", 404);
  const bytes = details ? await payslips(shop.name, query, report, details) : await workbook(shop.name, query, report);
  const file = "payroll-" + query.start + "-" + query.end + (pdf ? ".pdf" : ".xlsx");
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": (pdf ? "inline" : "attachment") + '; filename="' + file + '"',
    "Cache-Control": "private, no-store",
  } });
});
