import ExcelJS from "exceljs";
import type { Transaction } from "@/lib/db";

export async function registry(db: Transaction, orderId: string, clientId?: string) {
  const { kizCodes } = await db.order.findUniqueOrThrow({ where: { id: orderId, clientId }, select: {
    kizCodes: { where: { status: { in: clientId ? ["VERIFIED"] : ["VERIFIED", "DAMAGED", "FREE"] } },
      select: { boxCode: true, gtin14: true, kizCi: true, kizFullRaw: true, status: true,
        gtinMap: { select: { color: true, size: true } } },
      orderBy: [{ boxCode: "asc" }, { gtin14: "asc" }, { kizCi: "asc" }] },
  } });
  const book = new ExcelJS.Workbook();
  const tabs = { VERIFIED: "Верифицировано", DAMAGED: "Брак", FREE: "Свободно" } as const;
  // Экранирование ST_Xstring позволяет Excel восстановить GS, запрещённый в XML 1.0.
  const escape = (s: string) => s.replace(/_x[\da-f]{4}_/gi, value => "_x005F" + value).replaceAll("\x1d", "_x001D_");
  for (const [status, title] of Object.entries(tabs)) {
    if (clientId && status !== "VERIFIED") continue;
    const sheet = book.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.columns = [22, 20, 20, 14, 42, 110].map(width => ({ width, style: { numFmt: "@" } }));
    const heading = sheet.addRow(["Номер короба", "GTIN", "Цвет", "Размер", "КИ (31 символ)", "Полный КМ"]);
    heading.font = { bold: true, color: { argb: "FFFFFFFF" } };
    heading.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF104A43" } };
    sheet.autoFilter = "A1:F1";
    for (const row of kizCodes) {
      if (row.status !== status) continue;
      sheet.addRow([row.boxCode, row.gtin14, row.gtinMap.color, row.gtinMap.size, row.kizCi, row.kizFullRaw]
        .map(cell => cell === null ? "" : escape(cell)));
    }
  }
  return book.xlsx.writeBuffer();
}
