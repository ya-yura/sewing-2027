import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { scanBuffer } from "@/lib/terminal/scanner";
import { scanInput } from "@/lib/terminal/work";
import { accountingDates } from "@/lib/terminal/earnings";

it("сканер читает быстрый QR до Enter в обеих раскладках, пропускает поля и медленный ввод", () => {
  const token = "abcdef01-2345-4678-9012-abcdef012345";
  const ru = token.replace(/[a-f]/g, key => "фисвуа"["abcdef".indexOf(key)]!);
  function type(text: string, delay: number, typing = false) {
    const scan = scanBuffer();
    let time = 0;
    const press = (key: string) => scan({ key, code: "", altKey: false, ctrlKey: false, metaKey: false }, time += delay, typing);
    for (const key of text) expect(press(key)).toBeNull();
    const result = press("Enter");
    expect(press("Enter")).toBeNull();
    return result;
  }
  expect(type(token, 10)).toBe(token);
  expect(type(ru.toUpperCase(), 10)).toBe(token);
  expect(type(token, 105)).toBeNull();
  expect(type(token, 5, true)).toBeNull();
});

it("принимает от одной до трёх разных операций и UUID v4 скана", () => {
  const key = randomUUID();
  const data = { clientEventId: randomUUID(), qrToken: randomUUID(), operationKeys: [key] };
  expect(scanInput.parse({ ...data, totalRub: "1000" })).toEqual(data);
  for (const operationKeys of [[], [key, key.toUpperCase()], [key, randomUUID(), randomUUID(), randomUUID()]]) {
    expect(scanInput.safeParse({ ...data, operationKeys }).success).toBe(false);
  }
  expect(scanInput.safeParse({ ...data, clientEventId: "abcdef01-2345-1678-9012-abcdef012345" }).success).toBe(false);
});

it("начинает неделю в понедельник по Москве даже на границе года", () => {
  expect(accountingDates(new Date("2025-12-31T21:00:00Z"))).toEqual({
    today: Date.UTC(2026, 0, 1), week: Date.UTC(2025, 11, 29), month: Date.UTC(2026, 0, 1),
  });
});
