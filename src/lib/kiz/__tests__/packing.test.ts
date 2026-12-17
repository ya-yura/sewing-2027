import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { BinaryBitmap, BitArray, Code128Reader, DataMatrixReader, EAN13Reader, HybridBinarizer, RGBLuminanceSource } from "@zxing/library";
import { labelsPdf } from "@/worker/jobs/generateLabelsPdf";
import { parseCode, GS } from "../parser";
import { thermalPages } from "../thermal";
import { wedge } from "../scanner";

it("восстанавливает регистр и знаки по физическим клавишам, пропускает Ctrl+]", () => {
  const read = wedge();
  const events = [
    ["ф", "KeyA"], ["В", "KeyD", true], ["№", "Digit3", true], ["Э", "Quote", true],
    ["ю", "Period"], ["ь", "KeyM"], ["]", "BracketRight", false, true], ["Enter", "Enter"],
  ] as const;
  const result = events.map(([key, code, shiftKey = false, ctrlKey = false], i) =>
    read({ key, code, shiftKey, ctrlKey, altKey: false, metaKey: false }, i * 10));
  expect(result.at(-1)).toBe('aD#".m');
});

it.each(["40", "60"] as const)("читает DataMatrix с отпечатка ZPL 58×%s после рендеринга PDF", async height => {
  const raw = '0104601234567893215(C6)"+/=,;ab' + GS + "91abcd" + GS + "92" + '^FNC1' + "X".repeat(39);
  const mpBarcode = height === "40" ? "0000123456789" : "4006381333931";
  const bytes = await labelsPdf({ model: "Футболка", size: "S", color: "Мята", composition: "95% хлопок, 5% эластан",
    height, date: "2026-12-17", mpBarcode }, [parseCode(raw)]);
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 164.41, height: height === "40" ? 113.39 : 170.08 });
  for await (const label of thermalPages(bytes)) {
    const zpl = label.toString();
    expect(zpl).toContain("^PW464^LL" + (height === "40" ? 320 : 480));
    const bits = Buffer.from(zpl.split("^GFA,")[1]!.split(",")[3]!.split("^FS")[0]!, "hex");
    const stripe = new BitArray(464);
    const y = (height === "40" ? 320 : 480) - 60;
    for (let x = 0; x < 464; x++) {
      if (bits[y * 58 + (x >> 3)]! & (128 >> (x % 8))) stripe.set(x);
    }
    const reader = height === "40" ? new Code128Reader() : new EAN13Reader();
    expect(reader.decodeRow(y, stripe).getText()).toBe(mpBarcode);
    const side = height === "40" ? 176 : 205;
    const pixels = new Uint8ClampedArray(side * side);
    for (let i = 0; i < pixels.length; i++) {
      const offset = Math.floor(i / side) * 464 + i % side;
      pixels[i] = bits[offset >> 3]! & (128 >> (offset % 8)) ? 0 : 255;
    }
    const source = new RGBLuminanceSource(pixels, side, side);
    const result = new DataMatrixReader().decode(new BinaryBitmap(new HybridBinarizer(source)));
    expect(result.getRawBytes()[0]).toBe(232);
    expect(Buffer.from(result.getText())).toEqual(Buffer.from(GS + raw));
  }
}, 45000);
