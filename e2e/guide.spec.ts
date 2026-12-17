import { expect, test } from "@playwright/test";

test("справка на смартфоне, учебный скан и поиск без входа", async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const writes: string[] = [];
  page.on("request", req => { if (req.method() !== "GET") writes.push(req.url()); });
  await page.goto("/help", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Пробный скан" }).click();
  await expect(page.getByRole("checkbox", { name: /Стачать плечи/ })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Втачать рукав/ }).check();
  await page.getByRole("button", { name: "Выполнено (+105.00 ₽)" }).click();
  await expect(page.getByText(/Здесь данные не сохраняются/)).toBeVisible();
  await page.getByRole("combobox").selectOption("CUTTER");
  const edition = await page.getByRole("link", { name: "PDF · Закройщик" }).getAttribute("href");
  expect(edition).toBe("/help/manual/CUTTER");
  expect((await (await request.get(edition!)).body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.getByRole("searchbox").fill("м15");
  await page.getByRole("button", { name: /Приёмка ткани/ }).click();
  await expect(page.getByText(/на складе будет 19,80/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (process.env.GUIDE_PREVIEW) await page.screenshot({ path: "dist/mobile.png", fullPage: true });
  await page.getByRole("searchbox").fill("несуществующееслово");
  await expect(page.getByText(/Совпадений нет/)).toBeVisible();
  await page.getByRole("button", { name: "Показать все" }).click();
  await expect(page.getByRole("button", { name: /Первый заказ/ })).toBeVisible();
  expect(writes).toEqual([]);
  const pdf = await request.get("/help/manual");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});
