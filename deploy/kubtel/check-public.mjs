// Только для проверки собственного выпуска. Не выводим пароли, cookie и содержимое ответов.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { request as http } from "node:http";
import { request as https } from "node:https";

const origin = process.env.APP_URL;
const run = process.env.CHECK_RUN;
assert.match(run, /^[a-f0-9]{32}$/);
const local = origin === "http://127.0.0.1:3000";
if (!local) {
  assert.equal(new URL(origin).protocol, "https:");
  assert.ok(process.env.CADDY_IP);
}

function browser() {
  let cookie = "";
  return async (path, body, expected = 200) => new Promise((resolve, reject) => {
    const { host, hostname } = new URL(origin);
    const req = (local ? http : https)({
      hostname: local ? hostname : process.env.CADDY_IP,
      port: local ? 3000 : 443, servername: hostname,
      path, method: body ? "POST" : "GET",
      headers: { Host: host, Origin: origin, Cookie: cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
    }, res => {
      const session = res.headers["set-cookie"]?.find(value => value.startsWith("shop_session="));
      if (session) cookie = session.split(";")[0];
      let text = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { text += chunk; });
      res.on("end", () => {
        if (res.statusCode !== expected) reject(new Error(path + " HTTP " + res.statusCode + ", ожидался " + expected));
        else resolve(text);
      });
      res.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(30000, () => req.destroy(new Error("Таймаут " + path)));
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

const shops = ["a", "b"].map(key => ({
  call: browser(), name: "QA-" + run + key, client: "Client-" + run + key,
  email: "check-" + run + key + "@example.invalid", password: randomBytes(32).toString("hex"),
}));
const guest = browser();
assert.ok((await guest("/")).includes("Начать бесплатно"), "Нет регистрации на главной");
assert.ok((await guest("/register")).includes("Создать цех"), "Недоступна форма");
assert.ok((await guest("/help")).includes("Пробный скан"), "Нет справки");
const payload = name => ({ name, inn: "", contactName: "", contactPhone: "" });
async function clientId(shop, other) {
  const page = (await shop.call("/dashboard/clients")).replaceAll('\\"', '"');
  assert.ok(page.includes(shop.client) && !page.includes(other.client), "Нарушена изоляция списка");
  const id = page.match(new RegExp('"id":"([0-9a-f-]{36})","name":"' + shop.client + '"'))?.[1];
  assert.ok(id, "Не найден идентификатор тестового заказчика");
  return id;
}
try {
  for (const { call, email, password, name, client } of shops) {
    await call("/api/auth/register", { email, password, name, inn: "0000000000", consent: true, offer: true });
    const page = await call("/dashboard");
    assert.ok(page.includes(name) && page.includes("Первая смена") && page.includes("PRO"), "Проверьте кабинет и тариф");
    await call("/api/clients", payload(client));
    await call("/api/auth/logout", {});
    await call("/api/auth/login", { email, password });
  }
  console.log("Два цеха созданы, PRO, онбординг и повторный вход проверены");
  for (const [i, shop] of shops.entries()) {
    const other = shops[1 - i];
    const foreign = await clientId(other, shop);
    await shop.call("/api/clients", { ...payload("Denied-" + run), id: foreign }, 404);
    await clientId(other, shop);
    assert.ok(!(await shop.call("/dashboard")).includes(other.name), "Посторонний цех в кабинете");
  }
  console.log("Оба списка изолированы, обе чужие правки отклонены с HTTP 404, исходные записи сохранены");
} finally {
  await Promise.allSettled(shops.map(s => s.call("/api/auth/logout", {})));
}
