import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import bwipjs from "bwip-js/node";
import { PDFDocument, PageSizes, rgb, type PDFFont } from "pdf-lib";
import type { UserRole } from "@/generated/prisma/enums";
import { roles } from "./auth/rbac";

type Badge = { fullName: string; employeeNumber: string | null; role: UserRole; badgeToken: string | null };
const ink = rgb(0.06, 0.21, 0.19);
const green = rgb(0.03, 0.38, 0.31);

function fit(font: PDFFont, text: string, size: number, width: number) {
  const chars = Array.from(text);
  while (chars.length && font.widthOfTextAtSize(chars.join(""), size) > width) chars.pop();
  return chars.length === Array.from(text).length ? text : chars.slice(0, -1).join("") + "…";
}

export function wrap(text: string, font: PDFFont, size: number, width: number) {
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

export async function sheet() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const load = async (weight: string) => doc.embedFont(
    await readFile(join(process.cwd(), "public", "fonts", "Roboto-" + weight + ".ttf")), { subset: true });
  const [regular, bold] = await Promise.all([load("Regular"), load("Bold")]);
  return { doc, regular, bold };
}

export async function qrImage(doc: PDFDocument, text: string) {
  const options = { bcid: "qrcode", text, scale: 5, eclevel: "M", padding: 0 };
  return doc.embedPng(await bwipjs.toBuffer(options));
}

export async function badgeSheet(shop: { name: string; terminalCode: string }, people: Badge[]) {
  const { doc, regular, bold } = await sheet();
  const name = fit(bold, shop.name, 10, 238);
  for (const [i, person] of people.entries()) {
    if (!person.badgeToken) throw new Error("Сотруднику не выдан бейдж.");
    const page = i % 10 === 0 ? doc.addPage(PageSizes.A4) : doc.getPage(Math.floor(i / 10));
    const x = 28 + (i % 2) * 270;
    const y = 50 + (4 - Math.floor(i % 10 / 2)) * 148;
    const label = (text: string, dx: number, dy: number, size: number, font = regular, color = ink) =>
      page.drawText(text, { x: x + dx, y: y + dy, size, font, color });
    if (i % 10 === 0) {
      label("ШвейПоток   /   Бейджи сотрудников", 0, 164, 12, bold);
      label("Лист " + doc.getPageCount() + " из " + Math.ceil(people.length / 10), 470, 164, 10);
      label("Храните бейдж как пароль. При утрате сообщите владельцу цеха.", 0, -615, 10);
    }
    page.drawRectangle({ x, y, width: 270, height: 148, borderColor: rgb(0.65, 0.72, 0.7), borderWidth: 0.5 });
    label(name, 14, 122, 10, bold, green);
    const lines = person.fullName.split(/\s+/);
    label(fit(bold, lines.shift() ?? "", 15, 142), 14, 88, 15, bold);
    label(fit(bold, lines.join(" "), 12, 142), 14, 70, 12, bold);
    label(roles[person.role], 14, 46, 11);
    label(fit(regular, "№ " + person.employeeNumber, 10, 142), 14, 23, 10);
    const qr = await qrImage(doc, shop.terminalCode + ":" + person.badgeToken);
    page.drawImage(qr, { x: x + 169, y: y + 24, width: 86, height: 86 });
  }
  return doc.save();
}

type RollLabel = {
  id: string; materialName: string; color: string; lotNumber: string | null;
  quantity: string; width: string; client: string; document: string;
};

export async function rollSheet(rolls: RollLabel[]) {
  const { doc, regular, bold } = await sheet();
  for (const [i, roll] of rolls.entries()) {
    const page = i % 8 ? doc.getPage(Math.floor(i / 8)) : doc.addPage(PageSizes.A4);
    const x = 26 + (i % 2) * 272;
    const y = 41 + (3 - Math.floor(i % 8 / 2)) * 190;
    if (i % 8 === 0) {
      page.drawText("ШвейПоток   /   Рулоны", { x, y: 812, font: bold, size: 12, color: ink });
      page.drawText("Лист " + doc.getPageCount() + " из " + Math.ceil(rolls.length / 8),
        { x: 498, y: 812, font: regular, size: 10, color: ink });
    }
    page.drawRectangle({ x, y, width: 272, height: 190, borderWidth: 0.6, borderColor: rgb(.6, .7, .66) });
    const line = (value: string, dy: number, size = 10, width = 145, font = regular) =>
      page.drawText(fit(font, value.replace(/\s+/g, " "), size, width), {
        x: x + 12, y: y + dy, font, size, color: font === bold ? green : ink,
      });
    line(roll.client, 166, 11, 247, bold);
    line(roll.materialName, 141, 14, 247, bold);
    line(roll.color, 116, 12);
    line("Партия " + (roll.lotNumber || "—"), 97);
    line("Ширина " + roll.width, 79);
    line("Принято " + roll.quantity, 56, 12, 150, bold);
    line(roll.document, 32, 10, 247);
    line(roll.id, 14, 9, 247);
    page.drawImage(await qrImage(doc, roll.id), { x: x + 171, y: y + 47, width: 85, height: 85 });
  }
  return doc.save();
}
