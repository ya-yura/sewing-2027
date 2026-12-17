import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { createServer, connect } from "node:net";
import { once } from "node:events";

// Проверка внешнего сайта без отправки форм и создания данных.
const origin = new URL("https://shveypotok.151.252.104.38.sslip.io");
const localAddress = process.env.KUBTEL_SOURCE_IP;
const bridge = localAddress && createServer(client => {
  const upstream = connect({ host: "151.252.104.38", port: 443, localAddress });
  const close = () => { upstream.destroy(); client.destroy(); };
  client.on("error", close).on("close", close);
  upstream.on("error", close).on("close", close);
  client.pipe(upstream).pipe(client);
});
const args = [];
if (bridge) {
  bridge.listen(0, "127.0.0.1");
  await once(bridge, "listening");
  args.push("--host-resolver-rules=MAP " + origin.hostname + " 127.0.0.1:" + bridge.address().port,
    "--no-proxy-server", "--disable-quic");
}
let browser;
try {
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL, args });
  await mkdir("test-results", { recursive: true });
  for (const width of [1440, 375]) {
    const page = await browser.newPage({ baseURL: origin.href, viewport: { width, height: 900 } });
    page.setDefaultTimeout(45000);
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("link", { name: "Войти", exact: true })).toHaveAttribute("href", "/login");
    for (const plan of ["START", "PRO", "FACTORY"]) {
      await expect(page.getByRole("heading", { name: plan, exact: true })).toBeVisible();
    }
    await page.screenshot({ path: "test-results/public-" + width + ".png", fullPage: true });
    await page.getByRole("button", { name: "Упаковка", exact: true }).click();
    await expect(page.getByText("60 из 120")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("link", { name: "Начать бесплатно" }).first().click();
    await expect(page.getByRole("button", { name: "Создать цех" })).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(new URL("/register", origin).href);
    await page.goto("/login");
    await expect(page.getByRole("link", { name: "Зарегистрировать цех" })).toHaveAttribute("href", "/register");
    await page.close();
    console.log("Главная, тарифы, интерактивный заказ, регистрация и вход проверены при ширине", width);
  }
} finally {
  await browser?.close();
  if (bridge) bridge.close();
}
