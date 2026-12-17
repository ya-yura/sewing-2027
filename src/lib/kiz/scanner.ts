// Сканер эмулирует физические клавиши США. event.key в русской раскладке меняет и буквы, и знаки.
const symbols: Record<string, string> = {
  Minus: "-_", Equal: "=+", BracketLeft: "[{", BracketRight: "]}", Semicolon: ";:",
  Quote: "'\"", Comma: ",<", Period: ".>", Slash: "/?", Backquote: "`~", Backslash: "\\|",
};
type Key = Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey">;

export function packingKey(event: Key) {
  const { key, code, shiftKey } = event;
  if (event.ctrlKey || event.altKey || event.metaKey || key.length !== 1) return "";
  if (/^Key[A-Z]$/.test(code)) {
    const letter = code.slice(3);
    return shiftKey ? letter : letter.toLowerCase();
  }
  if (/^Digit\d$/.test(code)) return shiftKey ? ")!@#$%^&*("[Number(code.slice(-1))]! : code.slice(-1);
  return symbols[code]?.[shiftKey ? 1 : 0] ?? key;
}

export function wedge() {
  let text = "", previous = 0;
  return (event: Key, now: number) => {
    if (now - previous > 150) text = "";
    previous = now;
    if (event.key === "Enter") {
      const result = text;
      text = "";
      return result;
    }
    if (text.length < 512) text += packingKey(event);
    return "";
  };
}
