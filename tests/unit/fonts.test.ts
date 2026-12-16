import { readFileSync } from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { expect, it } from "vitest";

it.each(["Regular", "Bold"])("Roboto %s содержит русскую кириллицу", (weight) => {
  const font = fontkit.create(readFileSync(`public/fonts/Roboto-${weight}.ttf`));
  for (const letter of "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя") {
    expect(font.hasGlyphForCodePoint(letter.charCodeAt(0))).toBe(true);
  }
});
