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

export function encodeSvg(kizFullRaw: string) {
  return bwipjs.toSVG(options(kizFullRaw));
}
