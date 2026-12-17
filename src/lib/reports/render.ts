import ExcelJS from "exceljs";
import JSZip from "jszip";
import { PageSizes, rgb } from "pdf-lib";
import { sheet, wrap } from "@/lib/badges";
import type { Report } from "./tollingReport";

const title = "Отчёт об использовании давальческого сырья";
const basis = "Пункт 1 статьи 713 ГК РФ";
const goods = ["Модель", "Размер", "Цвет", "Выпущено, шт."];
const fields = ["Материал", "Цвет", "Ед.", "Начальный остаток", "Принято по М-15 (факт)", "Расход по норме",
  "Раскрой (факт)", "Отходы по норме", "Сверх нормы", "Брак ткани заказчика", "Возвратный лоскут",
  "Другие заказы, нетто", "Возвращено заказчику", "На складе к возврату"];
const note = "Норма рассчитана по фактическому крою. Лоскут возвращён на склад. Выпуск учитывается по упакованным пачкам.";
const signatures = ["Исполнитель __________________ /__________________/", "Заказчик __________________ /__________________/"];

export async function reportXlsx(report: Report) {
  const book = new ExcelJS.Workbook();
  for (const [name, columns, rows] of [["Баланс сырья", fields, report.rows], ["Готовая продукция", goods, report.products]] as const) {
    const tab = book.addWorksheet(name, { pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true,
      fitToHeight: 0, fitToWidth: 1 } });
    tab.columns = columns.map((_, i) => ({ width: i === 0 ? 32 : i === 1 ? 18 : columns === goods ? 24 : 15 }));
    function line(value: string) {
      const row = tab.addRow([value]);
      tab.mergeCells(row.number, 1, row.number, columns.length);
      row.alignment = { vertical: "middle", wrapText: true };
      row.height = 24 * Math.ceil(value.length / (columns === goods ? 74 : 125));
    }
    for (const value of [title, basis, ...report.header]) line(value);
    tab.getRow(1).font = { bold: true, size: 15 };
    const heading = tab.addRow([...columns]);
    heading.font = { bold: true, color: { argb: "FFFFFFFF" } };
    heading.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF15584C" } };
    heading.height = 48;
    heading.alignment = { wrapText: true, vertical: "middle" };
    tab.pageSetup.printTitlesRow = heading.number + ":" + heading.number;
    for (const cells of rows) {
      const row = tab.addRow(cells);
      row.height = 18 * Math.max(2, ...cells.slice(0, 3).map(s => Math.ceil(s.length / 14)));
      row.alignment = { vertical: "middle", wrapText: true };
      for (let i = 4; i <= cells.length; i++) {
        const cell = row.getCell(i);
        if (columns === goods) cell.value = Number(cells[i - 1]);
        else {
          cell.value = { formula: cells[i - 1]!, result: cells[i - 1]! };
          cell.numFmt = "#,##0.000";
        }
      }
    }
    if (!rows.length) line("Нет данных");
    line(note);
    signatures.forEach(line);
  }
  // ExcelJS не поддерживает Decimal. Сохраняем числовые ячейки без промежуточного float.
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  const path = "xl/worksheets/sheet1.xml";
  const xml = await zip.file(path)!.async("string");
  zip.file(path, xml.replace(/(<c r="[D-N]\d+"[^>]*?) t="str"><f>(-?\d+\.\d{3})<\/f><v>\2<\/v>/g,
    '$1 t="n"><v>$2</v>'));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function reportPdf(report: Report) {
  const { doc, regular, bold } = await sheet();
  const [height, width] = PageSizes.A4;
  const green = rgb(.05, .32, .27), ink = rgb(.08, .17, .15), grey = rgb(.9, .94, .93);
  const left = 25, body = width - 2 * left;
  let page = doc.addPage([width, height]), y = height - 33;
  function room(space: number) {
    if (y - space >= 29) return false;
    page = doc.addPage([width, height]);
    y = height - 33;
    page.drawText(title + " · " + report.header[0], { x: left, y, font: bold, size: 10, color: green });
    y -= 18;
    return true;
  }
  function line(text: string, size = 9, strong = false) {
    const font = strong ? bold : regular;
    for (const str of wrap(text, font, size, body)) {
      room(size + 6);
      page.drawText(str, { x: left, y, font, size, color: strong ? green : ink });
      y -= size + 5;
    }
  }
  line(title, 16, true);
  line(basis);
  report.header.forEach(value => line(value));
  function table(name: string, headings: string[], rows: string[][], widths: number[]) {
    room(90);
    y -= 9;
    line(name, 11, true);
    function draw(cells: string[], header = false) {
      const font = header ? bold : regular;
      const lines = cells.map((cell, i) => {
        let size = 8;
        if (i >= 3 && !header) size = Math.min(size, (widths[i]! - 6) / font.widthOfTextAtSize(cell, 1));
        return { size, parts: wrap(cell, font, size, widths[i]! - 6) };
      });
      const h = Math.max(...lines.map(cell => cell.parts.length)) * 10 + 9;
      if (room(h) && !header) draw(headings, true);
      let x = left;
      lines.forEach(({ parts, size }, i) => {
        const w = widths[i]!;
        page.drawRectangle({ x, y: y - h, width: w, height: h, color: header ? green : rgb(1,1,1), borderColor: grey, borderWidth: .5 });
        parts.forEach((value, j) => page.drawText(value, { x: x + 3, y: y - 12 - j * 10, font, size,
          color: header ? rgb(1,1,1) : ink }));
        x += w;
      });
      y -= h;
    }
    draw(headings, true);
    rows.forEach(row => draw(row));
    y -= 12;
    if (!rows.length) line("Нет данных");
  }
  table("Баланс сырья", fields, report.rows, [101, 63, 23, ...Array<number>(11).fill((body - 187) / 11)]);
  table("Готовая продукция", goods, report.products, [body - 410, 100, 160, 150]);
  room(66);
  line(note, 8);
  y -= 19;
  signatures.forEach((value, i) => page.drawText(value, { x: left + body / 2 * i, y, font: bold, size: 10 }));
  doc.getPages().forEach((item, i) => item.drawText((i + 1) + " / " + doc.getPageCount(), { x: width - 64, y: 13, font: regular, size: 8 }));
  return doc.save();
}
