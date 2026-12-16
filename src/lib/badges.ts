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

export async function badgeSheet(shop: { name: string; terminalCode: string }, people: Badge[]) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const load = async (weight: string) => doc.embedFont(
    await readFile(join(process.cwd(), "public", "fonts", "Roboto-" + weight + ".ttf")), { subset: true });
  const [regular, bold] = await Promise.all([load("Regular"), load("Bold")]);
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
    const options = { bcid: "qrcode", text: shop.terminalCode + ":" + person.badgeToken,
      scale: 5, eclevel: "M", padding: 0 };
    const png = await bwipjs.toBuffer(options);
    page.drawImage(await doc.embedPng(png), { x: x + 169, y: y + 24, width: 86, height: 86 });
  }
  return doc.save();
}
