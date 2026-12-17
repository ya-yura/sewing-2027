import bwipjs from "bwip-js/node";
import { drawObject, popGraphicsState, pushGraphicsState, scale, translate } from "pdf-lib";
import { sheet, wrap } from "@/lib/badges";
import { getTenantPrisma } from "@/lib/db";
import { matrixBits } from "@/lib/kiz/encoder";
import { fileKey, lifetime, type LabelData } from "@/lib/kiz/jobs";
import { displayDate } from "@/lib/payroll/calc";
import type { Redis } from "ioredis";

type Settings = Omit<LabelData, "tenantId" | "ids" | "gtin14" | "bundleId">;
type Code = { kizCi: string; kizFullRaw: string };

export async function labelsPdf(data: Settings, codes: Code[]) {
  const { doc, regular, bold } = await sheet();
  const width = 164.41, height = data.height === "40" ? 113.39 : 170.08;
  const ean = /^\d{13}$/.test(data.mpBarcode) && [...data.mpBarcode]
    .reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  const barcode = await doc.embedPng(await bwipjs.toBuffer({
    bcid: ean ? "ean13" : "code128", text: data.mpBarcode, scale: 3, height: 8, backgroundcolor: "ffffff",
  }));
  const side = data.height === "40" ? 53 : 64;
  const left = side + 10;
  const available = width - left - 5;
  const text = ["Модель " + data.model, "Размер " + data.size, "Цвет " + data.color,
    "Состав " + data.composition, "Дата производства " + displayDate(data.date)];
  let size = data.height === "40" ? 7 : 8;
  const lines = () => text.flatMap((line, i) => wrap(line, i < 2 ? bold : regular, size, available)
    .map(value => ({ value, font: i < 2 ? bold : regular })));
  let rows = lines();
  while (rows.length * size * 1.22 > height - 42 && size > 3) {
    size -= 0.25;
    rows = lines();
  }
  // Общая часть хранится в PDF один раз для всего тиража.
  const template = doc.addPage([width, height]);
  // Знак ЕАС на сетке 11×11, сторона 5,24 мм.
  const bottom = height - side - 24;
  for (const [x, y, w, h] of [
    [0, 0, 1, 11], [1, 0, 2, 1], [1, 5, 2, 1], [1, 10, 2, 1],
    [4, 0, 1, 11], [5, 10, 1, 1], [5, 5, 1, 1], [6, 0, 1, 11],
    [8, 0, 1, 11], [9, 0, 2, 1], [9, 10, 2, 1],
  ] as const) {
    template.drawRectangle({ x: 5 + x * 1.35, y: bottom + y * 1.35, width: w * 1.35, height: h * 1.35 });
  }
  template.drawText("КИ", { x: 24, y: bottom + 9, size: 6, font: regular });
  rows.forEach(({ value, font }, i) => template.drawText(value, { x: left, y: height - 4 - (i + 1) * size * 1.22, size, font }));
  template.drawImage(barcode, { x: 12, y: 13, width: width - 24, height: 18 });
  const fontSize = Math.min(7, 147 / regular.widthOfTextAtSize(data.mpBarcode, 1));
  template.drawText(data.mpBarcode, { x: (width - regular.widthOfTextAtSize(data.mpBarcode, fontSize)) / 2, y: 4, size: fontSize, font: regular });
  const background = await doc.embedPage(template);
  doc.removePage(0);
  for (const { kizCi, kizFullRaw } of codes) {
    const page = doc.addPage([width, height]);
    page.drawPage(background);
    page.drawText(kizCi.slice(-6), { x: 24, y: bottom, size: 7, font: bold });
    // Монохромный XObject без сглаживания и промежуточного PNG. Вокруг символа оставляем 5 пунктов.
    const bits = matrixBits(kizFullRaw);
    const image = doc.context.stream(bits.bytes, { Type: "XObject", Subtype: "Image",
      Width: bits.width, Height: bits.height, BitsPerComponent: 1, ColorSpace: "DeviceGray", Interpolate: false });
    const name = page.node.newXObject("DM", doc.context.register(image));
    // На термоголовке 8 точек/мм модуль занимает целое число точек.
    const dot = 72 / (25.4 * 8);
    const modules = Math.max(Math.ceil(120 / bits.width), Math.floor(side / dot / bits.width));
    const pixels = modules * bits.width;
    const inset = Math.round((side / dot - pixels) / 2) + 14;
    const edge = pixels * dot;
    page.pushOperators(pushGraphicsState(), translate(inset * dot, height - inset * dot - edge),
      scale(edge, edge), drawObject(name), popGraphicsState());
  }
  return doc.save();
}

export async function generateLabelsPdf(data: LabelData, jobId: string, redis: Redis) {
  const db = getTenantPrisma(data.tenantId);
  const codes = await db.kizPool.findMany({
    where: { id: { in: data.ids }, bundleId: data.bundleId, status: "PRINTED", gtin14: data.gtin14 },
    orderBy: { id: "asc" }, select: { kizCi: true, kizFullRaw: true },
  });
  if (!codes.length || codes.length !== data.ids.length) throw new Error("Список печати изменился.");
  const bytes = await labelsPdf(data, codes);
  await redis.set(fileKey(data.tenantId, jobId), Buffer.from(bytes), "EX", lifetime);
}
