import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { getSystemPrisma, getTenantPrisma } from "../src/lib/db";

test.afterAll(async () => { await getSystemPrisma().$disconnect(); });

test("от регистрации цеха до сдельной оплаты за пачку", async ({ page, browser, baseURL }) => {
  const email = randomUUID() + "@example.test";
  const worker = "Анна Тестовая";
  const operation = "Втачать рукав";
  const open = (path: string) => page.goto(path, { waitUntil: "networkidle" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const fill = (name: string, value: string) => page.locator('[name="' + name + '"]').fill(value);
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.setExtraHTTPHeaders({ "X-Real-IP": "127.0.0." + (1 + parseInt(email.slice(0, 2), 16) % 254) });
  await page.route("**/api/dadata/**", route => route.fulfill({ status: 404, json: {} }));
  await open("/register");
  await fill("email", email);
  await fill("password", randomUUID() + "Aa1!");
  await fill("inn", "0000000000");
  await fill("name", "Тестовый цех");
  for (const name of ["consent", "offer"]) await page.locator('[name="' + name + '"]').check();
  await button("Создать цех").click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByText("0 из 7", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Добавить сотрудника" })).toBeVisible();
  if (process.env.GUIDE_PREVIEW) await page.screenshot({ path: "dist/dashboard.png" });
  const employee = await page.request.post("/api/employees", {
    headers: { Origin: baseURL! },
    data: { fullName: worker, employeeNumber: "A1", role: "SEAMSTRESS", pin: "1234", isActive: true },
  });
  await expect(employee).toBeOK();

  await open("/dashboard/clients");
  await fill("name", "Бренд");
  await button("Сохранить заказчика").click();
  await expect(button("Бренд")).toBeVisible();

  await open("/dashboard/models/new");
  await page.locator("select[name=clientId][required]").selectOption({ label: "Бренд" });
  await page.getByLabel(/Название модели/).fill("Платье");
  await page.getByLabel(/Внутренний артикул/).fill("D1");
  for (const [label, tag] of [["Размеры", "S"], ["Цвета", "Мята"]] as const) {
    await field(label).fill(tag);
    await field(label).press("Enter");
  }
  await button("Добавить операцию").click();
  await field("Операция").fill(operation);
  await field("Оборудование").fill("Оверлок");
  await field("Расценка").fill("10.50");
  await field("Норма в секундах").fill("60");
  await button("Сохранить модель и техкарту").click();
  await page.waitForURL(/models\/[\da-f-]{36}$/);

  await open("/dashboard/warehouse");
  await page.locator("select[name=clientId][required]").selectOption({ label: "Бренд" });
  await fill("contractRef", "Д-1");
  await fill("docNumber", "М-1");
  await fill("docDate", new Date().toISOString().slice(0, 10));
  for (const [label, value] of Object.entries({
    Материал: "Хлопок", Цвет: "Мята", "По М-15": "20", Факт: "20", Ширина: "150",
  })) await page.locator("form").filter({has: button("Провести приёмку")}).getByLabel(label, { exact: true }).fill(value);
  await button("Провести приёмку").click();
  await page.waitForURL("**/warehouse?receipt=*");

  await open("/dashboard/orders/new");
  await page.getByLabel(/Заказчик/).selectOption({ label: "Бренд" });
  await page.getByLabel(/Модель/).selectOption({ index: 1 });
  await fill("orderNumber", "101");
  await fill("deadline", "2035-01-01");
  await fill("contractPriceUnit", "250");
  await field("Мята · S").fill("10");
  await button("Создать заказ").click();
  await page.waitForURL(/orders\/[\da-f-]{36}$/);
  const orderUrl = page.url();
  const orderId = orderUrl.split("/").pop()!;
  await open(orderUrl + "/cut");
  await field("Мята · S").fill("10");
  await field("Изделий в пачке").fill("10");
  await page.getByLabel(/Добавить рулон/).selectOption({ index: 1 });
  await page.getByLabel(/Настил/).fill("12.5");
  await button("Провести акт и создать пачки").click();
  await page.waitForURL(orderUrl);

  // Считываем из фикстуры только реквизиты для физического входа и сканирования.
  const { tenantId } = await getSystemPrisma().user.findUniqueOrThrow({ where: { email }, select: { tenantId: true } });
  const db = getTenantPrisma(tenantId);
  const { terminalCode } = await db.tenant.findFirstOrThrow({ select: { terminalCode: true } });
  const { qrToken } = await db.bundle.findFirstOrThrow({ where: { orderId }, select: { qrToken: true } });
  const terminal = await browser.newPage({ baseURL, extraHTTPHeaders: { "X-Real-IP": "127.0.0.1" } });
  try {
    await terminal.goto("/terminal", { waitUntil: "networkidle" });
    await terminal.getByLabel("Код цеха").fill(terminalCode);
    await terminal.locator("input[name=pin]").fill("1234");
    await terminal.getByRole("button", { name: "Войти по ПИН" }).click();
    await expect(terminal.getByRole("heading", { name: "Сканируйте QR пачки" })).toBeVisible();
    await terminal.keyboard.type(qrToken, { delay: 5 });
    await terminal.keyboard.press("Enter");
    await terminal.getByText(operation, { exact: true }).click();
    const sent = terminal.waitForResponse(r => r.url().endsWith("/api/terminal/work-logs"));
    await terminal.getByRole("button", { name: "Выполнено (+105.00 ₽)" }).click();
    expect((await sent).ok()).toBe(true);
  } finally { await terminal.close(); }

  await open("/dashboard");
  await expect(page.getByText("7 из 7", { exact: true })).toBeVisible();
  await page.getByText("Первая смена пройдена").click();
  await page.getByRole("link", { name: "Открыть зарплату" }).click();
  await page.waitForURL("**/dashboard/payroll");
  const row = page.getByRole("row").filter({ hasText: worker });
  await expect(row.getByText("105,00", { exact: true })).toHaveCount(2);
  await row.getByText(worker).click();
  await expect(page.getByText(operation, { exact: true })).toBeVisible();
});
