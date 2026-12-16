import { PageSizes, rgb, type PDFFont } from "pdf-lib";
import { qrImage, sheet } from "./badges";

type Card = {
  bundleCode: string; qrToken: string; color: string; size: string; qtyCurrent: number;
};
type Route = {
  orderNumber: string; modelName: string; operations: { seqOrder: number; name: string }[];
};
export type SheetFormat = "a4" | "thermal";
const mm = 72 / 25.4;
const ink = rgb(.07, .16, .15);
const accent = rgb(.02, .32, .27);

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const char of word) {
      if (font.widthOfTextAtSize(line + char, size) > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function routeSheets(format: SheetFormat, order: Route, cards: Card[]) {
  const { doc, regular, bold } = await sheet();
  const a4 = format === "a4";
  const pageSize: [number, number] = a4 ? PageSizes.A4 : [75 * mm, 120 * mm];
  const w = pageSize[0] / (a4 ? 2 : 1);
  const h = pageSize[1] / (a4 ? 2 : 1);
  const pad = a4 ? 19 : 12;
  const qrSize = a4 ? 92 : 72;
  const fontSize = a4 ? 10 : 9;
  const step = fontSize + 4;
  const width = w - 2 * pad;
  const operationLines = order.operations.flatMap(op =>
    wrap(op.seqOrder + ". " + op.name, regular, fontSize, width));
  const heading = wrap("Заказ № " + order.orderNumber, bold, fontSize, width - qrSize - 12);
  const modelLines = wrap(order.modelName, bold, fontSize + 1, width);
  const top = pad + Math.max(qrSize, 44 + heading.length * step) + 10;
  const perPage = Math.max(1, Math.floor((h - top - 2 * pad) / step));
  let slot = 0;
  for (const card of cards) {
    const qr = await qrImage(doc, card.qrToken);
    const seq = card.bundleCode.slice(card.bundleCode.lastIndexOf("-") + 1);
    const meta = [
      ...modelLines,
      ...wrap("Цвет " + card.color + "   /   Размер " + card.size, regular, fontSize, width),
    ];
    // В редком случае длинных реквизитов переносим их вместе с операциями.
    const lines = [...meta, "Маршрут", ...(operationLines.length ? operationLines : ["Операции не заданы"])];
    const count = Math.ceil(lines.length / perPage);
    for (let part = 0; part < count; part++, slot++) {
      const index = a4 ? slot % 4 : 0;
      const page = index ? doc.getPage(doc.getPageCount() - 1) : doc.addPage(pageSize);
      const x = (index % 2) * w;
      const y = pageSize[1] - Math.floor(index / 2) * h;
      const print = (text: string, offset: number, font = regular, size = fontSize, color = ink) =>
        page.drawText(text, { x: x + pad, y: y - offset, font, size, color });
      if (a4) page.drawRectangle({ x, y: y - h, width: w, height: h, borderWidth: .5, borderColor: rgb(.68, .71, .7) });
      page.drawImage(qr, { x: x + w - pad - qrSize, y: y - pad - qrSize, width: qrSize, height: qrSize });
      print("Пачка № " + seq, pad + 11, bold, fontSize + 1, accent);
      print(card.qtyCurrent + " шт.", pad + 32, bold, fontSize + 6);
      heading.forEach((text, i) => print(text, pad + 48 + i * step, bold));
      lines.slice(part * perPage, (part + 1) * perPage).forEach((text, offset) => {
        const n = part * perPage + offset;
        const header = n === meta.length;
        print(text, top + (offset + 1) * step, n === 0 || header ? bold : regular,
          n === 0 ? fontSize + 1 : fontSize, header ? accent : ink);
      });
      print("ШвейПоток   /   Маршрутный лист   " + (part + 1) + " из " + count, h - pad, regular, 8, accent);
    }
  }
  return doc.save();
}
