import { PageSizes, rgb } from "pdf-lib";
import { sheet, wrap } from "./badges";
import { audiences, guide, type Audience } from "./guide";

const ink = rgb(.07, .2, .18);
const teal = rgb(.03, .37, .31);
const mint = rgb(.91, .96, .94);
const sand = rgb(1, .96, .87);
const gold = rgb(.53, .31, .05);
const muted = rgb(.31, .41, .39);
const num = (n: number) => String(n).padStart(2, "0");

export async function manual(role?: Audience) {
  const topics = guide.filter(t => !role || t.for.includes(role));
  const { doc, regular, bold } = await sheet();
  doc.setTitle("ШвейПоток • Руководство пользователя");
  doc.setLanguage("ru-RU");
  for (let index = role ? 1 : 0; index <= topics.length; index++) {
    const page = doc.addPage(PageSizes.A4);
    const { width, height } = page.getSize();
    const column = width - 96;
    function text(value: string, x: number, top: number, size: number, color = ink, font = regular) {
      page.drawText(value, { x, y: height - top - size, size, font, color });
    }
    function block(top: number, h: number, color = mint) {
      page.drawRectangle({ x: 48, y: height - top - h, width: column, height: h, color });
    }
    text("ШвейПоток", 48, 32, 17, teal, bold);
    text("РУКОВОДСТВО   /   1.0", 432, 38, 10, muted, bold);
    block(68, 1);
    block(777, 1);
    text("ШвейПоток    /    " + (role ? audiences[role] : "Рабочая памятка"), 48, 791, 10, muted);
    const offset = role ? 0 : 1;
    text(num(index + offset) + "   /   " + num(topics.length + offset), 507, 791, 10, teal, bold);
    const t = topics[index - 1];
    if (!t) {
      text("От заказа до выплаты", 48, 93, 34, ink, bold);
      text("Начните с общей схемы или распечатайте отдельную памятку для смены.", 48, 150, 13, muted);
      guide.forEach((entry, i) => {
        const y = 202 + i * 40;
        if (i % 2 === 0) block(y, 40);
        text(entry.title, 62, y + 11, 13, ink, bold);
        text(num(i + 2), 510, y + 11, 13, teal, bold);
      });
      continue;
    }
    text(t.for.map(role => audiences[role]).join("   /   "), 48, 88, 11, teal, bold);
    let top = 117;
    for (const line of wrap(t.title, bold, 26, column)) {
      text(line, 48, top, 26, ink, bold);
      top += 32;
    }
    top += 9;
    for (const line of wrap(t.goal, regular, 14, column)) {
      text(line, 48, top, 14, muted);
      top += 19;
    }
    top += 22;
    t.steps.forEach((step, i) => {
      page.drawCircle({ x: 61, y: height - top - 9, size: 13, color: teal });
      text(String(i + 1), 57.5, top + 1, 12, rgb(1, 1, 1), bold);
      for (const line of wrap(step, regular, 13, column - 40)) {
        text(line, 88, top, 13);
        top += 18;
      }
      top += 18;
    });
    for (const [title, body, bg, color] of [
      ["Что проверить", t.check, mint, teal],
      [t.issue, t.remedy, sand, gold],
    ] as const) {
      const lines = wrap(body, regular, 12, column - 32);
      const h = 49 + lines.length * 16;
      block(top, h, bg);
      text(title, 64, top + 10, 13, color, bold);
      lines.forEach((line, i) => text(line, 64, top + 33 + i * 16, 12));
      top += h + 12;
    }
    if (top > 786) throw new Error("Переполнение памятки «" + t.title + "»");
  }
  return doc.save();
}
