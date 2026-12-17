import { z } from "zod";
import type { TenantDb } from "@/lib/db";
import { AccessError } from "@/lib/auth/http";
import { registry } from "@/lib/kiz/registry";
import { reportPdf, reportXlsx, scopeSchema, tollingReport } from "./tollingReport";

export async function download(db: TenantDb, clientId: string, params: URLSearchParams) {
  const { type, ...query } = Object.fromEntries(params);
  const scope = scopeSchema.parse(query);
  const format = z.enum(["pdf", "xlsx", "registry"]).parse(type);
  let bytes: Uint8Array;
  if (format === "registry") {
    if (!("orderId" in scope)) throw new AccessError("Укажите заказ.");
    bytes = new Uint8Array(await registry(db, scope.orderId, clientId));
  } else {
    const report = await db.$transaction(tx => tollingReport(tx, clientId, scope), { isolationLevel: "RepeatableRead", timeout: 30000 });
    if (!report) throw new AccessError("Заказ не найден.", 404);
    bytes = format === "pdf" ? await reportPdf(report) : await reportXlsx(report);
  }
  const pdf = format === "pdf";
  const name = format === "registry" ? "ki-verified.xlsx" : pdf ? "tolling.pdf" : "tolling.xlsx";
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": 'attachment; filename="' + name + '"',
    "Cache-Control": "private, no-store",
  } });
}
