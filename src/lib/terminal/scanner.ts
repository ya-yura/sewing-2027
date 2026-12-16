const latin = "qwertyuiop[]asdfghjkl;'zxcvbnm,./";
const russian = "йцукенгшщзхъфывапролджэячсмитьбю.";

export function readToken(text: string) {
  const token = text.trim().toLowerCase();
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(token) ? token : null;
}

type Key = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "metaKey">;

export function scanBuffer() {
  let buffer = "";
  let last = 0;
  return (event: Key, now: number, typing: boolean) => {
    if (typing || event.metaKey || event.ctrlKey || event.altKey || now - last > 100) buffer = "";
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return null;
    last = now;
    if (event.key === "Enter") {
      const result = readToken(buffer);
      buffer = "";
      return result;
    }
    if (event.key.length === 1) {
      const key = event.key.toLowerCase();
      const position = russian.indexOf(key);
      const char = event.code === "Minus" || event.code === "NumpadSubtract" ? "-" : latin[position] ?? key;
      buffer = buffer.length < 36 ? buffer + char : "";
    }
    return null;
  };
}
