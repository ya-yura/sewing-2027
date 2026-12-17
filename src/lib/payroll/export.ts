import ExcelJS from "exceljs";
import JSZip from "jszip";
import { PageSizes, rgb, type PDFPage } from "pdf-lib";
import { sheet, wrap } from "@/lib/badges";
import { columns, displayDate, headings, labels, rub, type Detail, type Range } from "./calc";
import type { Statement } from "./report";

const period = ({ start, end }: Range) => displayDate(start) + " — " + displayDate(end);

export async function workbook(shop: string, range: Range, { rows, totals }: Statement) {
  const book = new ExcelJS.Workbook();
  book.calcProperties.fullCalcOnLoad = true;
  const tab = book.addWorksheet("Ведомость", {
    views: [{ state: "frozen", xSplit: 1, ySplit: 4 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:4" },
  });
  tab.columns = [42, 19, 19, 18, 18, 18, 21].map(width => ({ width }));
  tab.mergeCells("A1:G1");
  tab.mergeCells("A2:G2");
  tab.getCell("A1").value = "Расчётная ведомость · " + shop;
  tab.getCell("A2").value = period(range) + "   /   Суммы в рублях";
  tab.getRow(1).font = { bold: true, size: 15 };
  tab.getRow(1).height = 28;
  tab.getRow(4).values = ["Сотрудник", ...columns.map(key => headings[key])];
  const last = rows.length + 5;
  for (const n of [4, last]) {
    const row = tab.getRow(n);
    row.height = 26;
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12564B" } };
    row.alignment = { vertical: "middle" };
  }
  tab.autoFilter = "A4:G" + (last - 1);
  for (const [i, row] of [...rows, { ...totals, name: "Итого" }].entries()) {
    const n = i + 5;
    const line = tab.getRow(n);
    line.getCell(1).value = row.name;
    line.getCell(1).alignment = { wrapText: true, vertical: "middle" };
    if (n !== last) line.height = Math.max(24, Math.ceil(row.name.length / 30) * 17);
    columns.forEach((key, j) => {
      const cell = line.getCell(j + 2);
      const value = row[key];
      const col = cell.address[0]!;
      const formula = n === last ? "ROUND(SUM(" + col + "5:" + col + (last - 1) + "),2)"
        : key === "total" ? "ROUND(SUM(B" + n + ":F" + n + "),2)" : value;
      cell.value = { formula, result: value };
      cell.numFmt = '#,##0.00;[Red](#,##0.00);0.00';
      cell.alignment = { horizontal: "right", vertical: "middle" };
    });
  }
  // ExcelJS помечает десятичные строки как текст. Записываем числовые значения
  // и кэш формул напрямую в OOXML, сохраняя копейки без преобразования в float.
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  const path = "xl/worksheets/sheet1.xml";
  const xml = await zip.file(path)!.async("string");
  zip.file(path, xml.replace(/(<c r="[B-G]\d+"[^>]*?) t="str"><f>([^<]+)<\/f><v>(-?\d+\.\d{2})<\/v>/g,
    (_, cell: string, formula: string, value: string) =>
      cell + ' t="n">' + (formula === value ? "" : "<f>" + formula + "</f>") + "<v>" + value + "</v>"));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function payslips(shop: string, range: Range, { rows }: Statement, details: Map<string, Detail>) {
  const { doc, regular, bold } = await sheet();
  const ink = rgb(.07, .16, .15), green = rgb(.04, .34, .29), tint = rgb(.91, .96, .94);
  const [width, height] = PageSizes.A4;
  const left = 36, right = width - left, body = right - left;
  for (const employee of rows) {
    const detail = details.get(employee.id);
    let page: PDFPage;
    let y = 0, count = 0;
    function text(value: string, x: number, size = 10, font = regular, color = ink) {
      page.drawText(value, { x, y, size, font, color });
    }
    function amount(value: string, size = 10, font = regular) {
      const label = rub(value) + " ₽";
      text(label, right - font.widthOfTextAtSize(label, size) - 8, size, font);
    }
    function start() {
      page = doc.addPage(PageSizes.A4);
      y = 25;
      text("ШвейПоток     /     Расчётный листок     /     " + period(range), left, 9, regular, green);
      text("Лист " + ++count, right - 46, 9);
      y = height - 46;
      text("Расчётный листок", left, 18, bold, green);
      text(period(range), right - 135, 11, bold);
      y -= 23;
      for (const line of wrap(shop, regular, 10, body)) { text(line, left); y -= 15; }
      y -= 5;
      for (const line of wrap(employee.name, bold, 13, body)) { text(line, left, 13, bold); y -= 17; }
      y -= 10;
    }
    function heading(title: string) {
      page.drawRectangle({ x: left, y: y - 7, width: body, height: 23, color: tint });
      text(title, left + 8, 11, bold, green);
    }
    start();
    columns.forEach(key => {
      if (key === "total") heading("Итого к выплате");
      else text(headings[key], left + 8);
      amount(employee[key], key === "total" ? 12 : 10, key === "total" ? bold : regular);
      y -= 21;
    });
    function section<T extends { date: string; amount: string }>(title: string, entries: T[] | undefined, describe: (row: T) => string) {
      if (!entries?.length) return;
      let first = true;
      for (const entry of entries) {
        const lines = wrap(describe(entry), regular, 10, body - 200);
        if (first || y - lines.length * 13 - 10 < 44) {
          if (y - lines.length * 13 - 50 < 44) start();
          y -= 14;
          heading(title);
          y -= 26;
          first = false;
        }
        text(displayDate(entry.date), left + 8, 9);
        amount(entry.amount);
        for (const line of lines) {
          if (y < 44) start();
          text(line, left + 76);
          y -= 13;
        }
        y -= 8;
      }
    }
    section("Сдельные операции", detail?.logs, row =>
      [row.bundle, row.operation, row.qty + " шт. × " + rub(row.rate) + " ₽"].join(" · "));
    section("Корректировки", detail?.changes, row =>
      [labels[row.type], row.bundle, row.reason].filter(Boolean).join(" · "));
  }
  return doc.save();
}
