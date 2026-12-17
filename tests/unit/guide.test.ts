import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { audiences, findTopics, guide } from "@/lib/guide";
import { manual } from "@/lib/guide-pdf";

it("находит темы по проблеме и профессии с учётом ё и вариантов тире", () => {
  expect(findTopics("  М15  промер ", "CUTTER").map(t => t.id)).toEqual(["stock"]);
  expect(findTopics("отчет", "CLIENT").map(t => t.id)).toEqual(["customer"]);
  expect(findTopics("нет связи", "SEAMSTRESS").map(t => t.id)).toEqual(["scan"]);
  expect(findTopics("премии", "CUTTER")).toEqual([]);
  expect(new Set(guide.map(t => t.id)).size).toBe(guide.length);
  for (const role of Object.keys(audiences)) expect(guide.some(t => t.for.some(r => r === role))).toBe(true);
});

it("собирает оглавление и отдельный лист А4 для каждой инструкции", async () => {
  const doc = await PDFDocument.load(await manual());
  expect(doc.getPageCount()).toBe(guide.length + 1);
  expect(doc.getTitle()).toContain("ШвейПоток");
  for (const page of doc.getPages()) expect(page.getHeight()).toBeCloseTo(841.89);
}, 30000);
