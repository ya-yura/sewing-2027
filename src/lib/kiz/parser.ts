export const GS = "\x1d";

export type KizCode = { gtin14: string; kizCi: string; kizFullRaw: string };
export type Issue = { line: number; message: string };
export type ParseReport = {
  validCodes: KizCode[];
  errors: Issue[];
  duplicatesInFile: Issue[];
};

const alphabet = /^[A-Za-z0-9!"%&'()*+,./_:;=<>?^-]+$/;

const tailSizes = { "92": [88, 44], "93": [4] };
const tailStart = 41;
const codeSizes = Object.values(tailSizes).flat().map(length => tailStart + length);

export function parseCode(raw: string): KizCode {
  if (!/^01\d{14}21/.test(raw)) throw new Error("Ожидаются 01, 14 цифр GTIN и 21.");
  const serial = raw.slice(18, 31);
  if (serial.length !== 13 || !/^[A-Za-z0-9]/.test(serial) || !alphabet.test(serial)) {
    throw new Error("Серийный номер должен содержать 13 допустимых символов и начинаться с кода страны.");
  }
  if (raw[31] !== GS) throw new Error("После 13 символов серии нужен разделитель GS (0x1D).");
  if (raw.slice(32, 34) !== "91" || !alphabet.test(raw.slice(34, 38)) || raw.length < 38) {
    throw new Error("Ожидается 91 и ключ проверки из 4 символов.");
  }
  if (raw[38] !== GS) throw new Error("После ключа проверки нужен разделитель GS (0x1D).");
  const ai = raw.slice(39, tailStart);
  const tail = raw.slice(tailStart);
  if (ai !== "92" && ai !== "93") throw new Error("Ожидается идентификатор 92 или 93.");
  if (!tailSizes[ai].includes(tail.length) || !alphabet.test(tail)) {
    throw new Error("Для " + ai + " требуется " + (ai === "92" ? "44 или 88" : "4") + " допустимых символа. Получено " + tail.length + ".");
  }
  return { gtin14: raw.slice(2, 16), kizCi: raw.slice(0, 31), kizFullRaw: raw };
}

// Запятая, точка с запятой и кавычка могут быть частью самого кода.
// Ищем границу поля после полного КМ, не делим серийник по символам CSV.
function* fields(line: string) {
  let pos = 0;
  while (pos < line.length) {
    const start = pos;
    const quoted = line[pos] === '"';
    if (quoted) pos++;
    const code = line.startsWith("01", pos);
    if (code && !quoted) {
      // Для некавыченных данных сначала проверяем полные варианты от длинного к короткому.
      let parsed: KizCode | undefined;
      for (const length of codeSizes) {
        const end = pos + length;
        if (end > line.length || (end < line.length && !/[,;\t]/.test(line[end]!))) continue;
        try { parsed = parseCode(line.slice(pos, end)); break; }
        catch { /* Это может быть знак внутри более короткого поля. */ }
      }
      if (parsed) {
        yield parsed;
        pos += parsed.kizFullRaw.length + 1;
        continue;
      }
    }
    let closed = !quoted;
    let value = "";
    while (pos < line.length) {
      const c = line[pos]!;
      if (quoted && c === '"' && line[pos + 1] === '"') {
        value += '"';
        pos += 2;
        continue;
      }
      const endQuote = quoted && c === '"' && (pos + 1 === line.length || /[,;\t]/.test(line[pos + 1]!));
      const separator = !quoted && /[,;\t]/.test(c);
      if (endQuote || separator) {
        const after = pos + (endQuote ? 2 : 1);
        const boundary = !code || endQuote || c === "\t" ||
          after >= line.length || /^"?01\d{14}21/.test(line.slice(after, after + 20));
        if (boundary) {
          if (endQuote) { closed = true; pos++; }
          break;
        }
      }
      value += c;
      pos++;
    }
    if (!closed) yield line.slice(start, pos);
    else if (value) yield value;
    pos++;
  }
}

function restorePdf(raw: string) {
  // Утрачен только GS. Не угадываем символы ключа или криптохвоста.
  return raw.replace(/^(01\d{14}21[^\x1d]{13})\x1d?(91[^\x1d]{4})\x1d?(9[23])/, "$1" + GS + "$2" + GS + "$3");
}

export function parseText(text: string, pdf = false): ParseReport {
  const validCodes: KizCode[] = [], errors: Issue[] = [], duplicatesInFile: Issue[] = [];
  const seen = new Map<string, number>();
  let line = 0;
  for (const [source] of text.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)) {
    line++;
    const content = source.trim();
    if (!content || (line === 1 && /^"?(?:Код маркировки|КМ|КИЗ|code|cis)"?$/i.test(content))) continue;
    for (const value of pdf ? [restorePdf(content)] : fields(content)) {
      if (errors.length + duplicatesInFile.length >= 100000) {
        errors.push({ line, message: "Достигнут предел отчёта. Разделите файл на части и повторите загрузку. Ничего не сохранено." });
        return { validCodes: [], errors, duplicatesInFile };
      }
      try {
        const item = typeof value === "string" ? parseCode(value) : value;
        const first = seen.get(item.kizCi);
        if (first) duplicatesInFile.push({ line, message: "Этот КИ уже встречался в строке " + first + "." });
        else {
          seen.set(item.kizCi, line);
          validCodes.push(item);
        }
      } catch (reason) {
        errors.push({ line, message: reason instanceof Error ? reason.message : "Неверная структура кода." });
      }
    }
  }
  return { validCodes, errors, duplicatesInFile };
}

async function pdfText(data: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = getDocument({ data: new Uint8Array(data), useSystemFonts: false, useWorkerFetch: false });
  try {
    const doc = await loading.promise;
    const lines: string[] = [];
    let length = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent({ disableNormalization: true });
      let line = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        length += item.str.length;
        if (length > 16 * 1024 * 1024) throw new Error("Слишком большой текст PDF.");
        line += item.str.replace(/\s+/g, "");
        if (item.hasEOL) { lines.push(line); line = ""; }
      }
      if (line) lines.push(line);
      page.cleanup();
    }
    return lines.join("\n");
  } finally { await loading.destroy(); }
}

export async function parseFile(data: Uint8Array, filename: string): Promise<ParseReport> {
  const pdf = /\.pdf$/i.test(filename);
  try {
    const text = pdf ? await pdfText(data) : new TextDecoder().decode(data);
    const report = parseText(text, pdf);
    if (!report.validCodes.length && !report.errors.length) {
      report.errors.push({ line: 1, message: pdf ? "В PDF нет текстовых кодов. Загрузите CSV или TXT." : "Файл пуст." });
    }
    return report;
  } catch {
    return { validCodes: [], duplicatesInFile: [], errors: [{ line: 1, message: "Не удалось прочитать файл. Попробуйте CSV или TXT." }] };
  }
}
