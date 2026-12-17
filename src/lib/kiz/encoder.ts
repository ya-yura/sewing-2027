import bwipjs from "bwip-js/node";
import { GS, parseCode } from "./parser";

export function encodeText(kizFullRaw: string) {
  parseCode(kizFullRaw);
  return "^FNC1" + kizFullRaw.replaceAll("^", "^094").replaceAll(GS, "^029");
}

function options(raw: string) {
  // После parse числовой ^094 снова становится началом команды parsefnc.
  // Дополнительный ^ завершает экранирование на втором проходе BWIPP.
  const text = encodeText(raw).replaceAll("^094", "^094^");
  return {
    bcid: "datamatrix", text, parse: true, parsefnc: true,
    scale: 5, padding: 3, backgroundcolor: "ffffff",
  };
}

export function encodePng(kizFullRaw: string): Promise<Buffer> {
  return bwipjs.toBuffer(options(kizFullRaw));
}

// Одна ячейка на пиксель. Границы и тихую зону задаёт макет этикетки.
export function matrixBits(raw: string) {
  const symbol = bwipjs.raw(options(raw))[0];
  if (!symbol || !("pixs" in symbol)) throw new Error("Не удалось построить DataMatrix.");
  const { pixx: width, pixy: height, pixs } = symbol;
  const stride = Math.ceil(width / 8);
  const bytes = Buffer.alloc(stride * height, 255);
  for (let i = 0; i < pixs.length; i++) {
    if (!pixs[i]) continue;
    const x = i % width;
    const offset = Math.floor(i / width) * stride + (x >> 3);
    bytes[offset] = bytes[offset]! & ~(128 >> (x % 8));
  }
  return { bytes, width, height };
}

export function encodeSvg(kizFullRaw: string) {
  return bwipjs.toSVG(options(kizFullRaw));
}
