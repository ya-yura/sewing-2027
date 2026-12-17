import { describe, expect, it } from "vitest";
import { BinaryBitmap, DataMatrixReader, DecodeHintType, HybridBinarizer, RGBLuminanceSource } from "@zxing/library";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { GS, parseCode, parseFile, parseText } from "../parser";
import { encodePng, encodeSvg, encodeText } from "../encoder";
import { summarize } from "../pool";
import { encodeZpl } from "../zpl";

const gtin = "04601234567893";
const serial = '5(C6)"+/=,;ab';
const ci = "01" + gtin + "21" + serial;
const tail = 'a(C6)"+/=_^FNC1'.padEnd(44, "X");
const raw = ci + GS + "91aB12" + GS + "92" + tail;
const legacy = raw + tail;
const short = raw.slice(0, 39) + "93" + '()="';
const quoted = (s: string) => '"' + s.replaceAll('"', '""') + '"';

describe("Коды маркировки лёгкой промышленности", () => {
  it("сохраняет КИ и полную строку без нормализации спецсимволов", () => {
    expect(parseCode(raw)).toEqual({ gtin14: gtin, kizCi: ci, kizFullRaw: raw });
    expect(parseCode(legacy).kizFullRaw).toHaveLength(129);
    expect(parseCode(short).kizFullRaw).toHaveLength(45);
    expect(parseCode(raw.replace("5(C6)", "A(C6)")).kizCi).toHaveLength(31);
    expect(encodeText(raw)).toEqual("^FNC1" + ci + "^02991aB12^02992" + tail.replace("^", "^094"));
  });

  it.each([",", ";", "\t", "\r\n"])("разбирает CSV с разделителем %j, включая кавычки и дубли разных хвостов", separator => {
    const next = short.replace("5(C6)", "B(C6)");
    const report = parseText("\uFEFF" + [quoted(raw), next, quoted(legacy)].join(separator));
    expect(report.errors).toEqual([]);
    expect(report.validCodes.map(row => row.kizFullRaw)).toEqual([raw, next]);
    expect(report.duplicatesInFile).toEqual([{ line: separator === "\r\n" ? 3 : 1, message: expect.stringContaining("1") }]);
  });

  it("продолжает после ошибок, сохраняет номера строк и не восстанавливает GS в TXT", () => {
    const bad = [raw.replace(GS, ""), raw.replaceAll(GS, ""), raw.slice(0, -1), raw.replace(gtin, gtin.slice(1)),
      raw.replace(serial, serial.slice(1)), raw.replace("91aB12", "91aB1"), raw.replace("92", "94"), raw + GS];
    const report = parseText([...bad, "", raw, legacy].join("\n"));
    expect(report.validCodes).toEqual([parseCode(raw)]);
    expect(report.errors.map(row => row.line)).toEqual(bad.map((_, i) => i + 1));
    expect(report.duplicatesInFile[0]?.line).toBe(bad.length + 3);
  });

  it("различает разделители CSV и знаки на границах короткого и длинного хвоста", () => {
    const value = legacy.slice(0, 45) + "," + legacy.slice(46, 85) + ";" + legacy.slice(86);
    expect(parseText(value).validCodes[0]?.kizFullRaw).toBe(value);
  });

  it("отклоняет незакрытое поле с экранированной кавычкой в конце", () => {
    expect(parseText(quoted(short).slice(0, -1)).errors).toHaveLength(1);
  });

  it("суммирует статусы нескольких GTIN одного варианта", () => {
    const mappings = [gtin, "00000000000001"].map(gtin14 => ({ gtin14, color: "Синий", size: "S", mpBarcode: "001" }));
    const result = summarize(mappings, [
      { gtin14: gtin, status: "FREE", _count: 3 }, { gtin14: gtin, status: "PRINTED", _count: 5 },
      { gtin14: "00000000000001", status: "VERIFIED", _count: 4 },
      { gtin14: "00000000000001", status: "DAMAGED", _count: 1 },
    ]);
    expect(result.variants).toEqual([{ color: "Синий", size: "S", loaded: 13, FREE: 3, PRINTED: 5, VERIFIED: 4, DAMAGED: 1 }]);
  });

  it("восстанавливает оба GS из текстового слоя PDF по фиксированным позициям", async () => {
    const doc = await PDFDocument.create();
    doc.addPage().drawText(raw.replaceAll(GS, ""), { size: 7 });
    const parsed = await parseFile(await doc.save(), "export.PDF");
    expect(parsed.errors).toEqual([]);
    expect(parsed.validCodes).toEqual([parseCode(raw)]);
    expect((await parseFile(Buffer.from("не PDF"), "bad.pdf")).errors).toHaveLength(1);
  });

  it.each([raw, short, legacy])("DataMatrix — побайтовое чтение через ZXing, случай %#", async value => {
    const png = await encodePng(value);
    const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true });
    const source = new RGBLuminanceSource(new Uint8ClampedArray(data), info.width, info.height);
    const result = new DataMatrixReader().decode(new BinaryBitmap(new HybridBinarizer(source)),
      new Map([[DecodeHintType.PURE_BARCODE, true]]));
    // ZXing JS возвращает первый служебный FNC1 как дополнительный ASCII 29.
    expect(result.getRawBytes()[0]).toBe(232);
    expect(result.getText()).toBe(GS + value);
    const bytes = Buffer.from(result.getText().slice(1), "utf8");
    expect(bytes).toEqual(Buffer.from(value, "utf8"));
    expect([...bytes].flatMap((byte, i) => byte === 29 ? [i] : [])).toEqual([31, 38]);
    expect(encodeSvg(value)).toContain("<svg");
  });

  it("ZPL сохраняет FNC1, GS, знаки подчёркивания и не внедряет команды", () => {
    const value = raw.replace("^FNC1", "^FS_1");
    const zpl = encodeZpl(value);
    expect(zpl).toContain("^BXN,6,200");
    const field = zpl.split("^FD")[1]!.split("^FS")[0]!;
    expect(field.match(/_1D/g)).toHaveLength(2);
    const bx = field.replace(/_([A-F0-9]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    expect(bx.slice(0, 2)).toBe("_1");
    expect(bx.slice(2).replaceAll("__", "_")).toBe(value);
  });
});
