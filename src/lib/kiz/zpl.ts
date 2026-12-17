import { GS, parseCode } from "./parser";

export function encodeZpl(kizFullRaw: string) {
  parseCode(kizFullRaw);
  // Сначала ^FH превращает _5F1 в _1 (FNC1 для ^BX). Прямой _101
  // поглотил бы первую цифру GTIN как часть шестнадцатеричного байта _10.
  const data = kizFullRaw.replaceAll("_", "_5F_5F").replaceAll("^", "_5E").replaceAll(GS, "_1D");
  return "^XA\n^FO30,30^BXN,6,200,,,,_^FH_^FD_5F1" + data + "^FS\n^XZ";
}
