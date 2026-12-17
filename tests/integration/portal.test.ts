import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { getSystemPrisma } from "@/lib/db";
import { rotate } from "@/lib/portal/access";
import { orders } from "@/lib/portal/data";
import { createBot, footer } from "@/lib/telegram/bot";
import { deliver } from "@/worker/jobs/telegram";
import { recordWork } from "@/lib/terminal/work";
import { pack } from "@/lib/kiz/packing";
import { bindGtin } from "@/lib/kiz/pool";
import { GET } from "../../app/portal/[portalToken]/download/route";
import { POST } from "../../app/portal/[portalToken]/upload/route";
import { POST as webhook } from "../../app/api/telegram/webhook/route";
import { sewingShop } from "./terminal-fixture";

afterAll(() => getSystemPrisma().$disconnect());

it("изолирует заказчика, проверяет тариф, ротацию, реестр, прогресс и доставку событий", async () => {
  const { db, tenant, worker, bundle, keys, cleanup } = await sewingShop();
  const tenantId = tenant.id;
  const chat = 888111777;
  const messages: string[] = [];
  const bot = createBot("123456789:test", async (url, init) => {
    if (String(url).endsWith("/getMe")) return Response.json({ ok: true, result: {
      id: 33, is_bot: true, username: "test_bot", first_name: "Тест",
    } });
    if (!String(url).endsWith("/sendMessage")) throw new Error("Неожиданный вызов");
    messages.push(JSON.parse(String(init?.body)).text);
    return Response.json({ ok: true, result: true });
  });
  await bot.init();
  const send = (text: string) => bot.handleUpdate({ update_id: messages.length + 1, message: {
    message_id: 1, date: 1, text, from: { id: chat, first_name: "Заказчик", is_bot: false },
    chat: { id: chat, type: "private", first_name: "Заказчик" },
    entities: text.startsWith("/start") ? [{ type: "bot_command", offset: 0, length: 6 }] : [],
  } });
  try {
    const client = await db.client.findFirstOrThrow();
    const other = await db.client.create({ data: { tenantId, name: "Чужой бренд" } });
    const b = await bundle(1);
    const orderId = b.orderId;
    const origin = new URL(process.env.APP_URL!).origin;
    const link = (token: string) => origin + "/portal/" + token;
    const file = (token: string, type = "registry") => GET(new Request(link(token) + "/download?type=" + type + "&orderId=" + orderId));
    const gtin14 = "04601234567893";
    const codes = [1,2].map(n => "01" + gtin14 + "215(C6)abcdef0" + n + "\x1d91abcd\x1d92" + "X".repeat(44));
    const upload = (token: string) => {
      const body = new FormData();
      body.set("orderId", orderId);
      body.set("file", new File([[...codes, "ошибка"].join("\n")], "km.csv"));
      return POST(new Request(link(token) + "/upload", { method: "POST", headers: { origin }, body }));
    };
    expect((await webhook(new Request(origin, { method: "POST" }))).status).toBe(403);
    const start = "/start " + client.portalToken;
    await send(start);
    expect((await file(client.portalToken)).status).toBe(404);
    expect(await db.client.count({ where: { tgChatId: BigInt(chat) } })).toBe(0);
    await db.tenant.update({ where: { id: tenantId }, data: { planTier: "PRO" } });
    await send(start);
    await send("Мои заказы");
    expect(messages.at(-1)).toContain("Блуза");
    await send("Остатки моей ткани");
    expect(messages.at(-1)).toContain("Свободных остатков нет.");
    await send("Ссылка на веб-портал");
    expect(messages.at(-1)).toContain(link(client.portalToken));
    expect(messages.join(" ")).not.toMatch(/Кузнецова|Чужой бренд|10.50/);
    expect((await upload(other.portalToken)).status).toBe(404);
    expect((await file(other.portalToken)).status).toBe(404);
    expect((await file(other.portalToken, "pdf")).status).toBe(404);
    expect(await (await upload(client.portalToken)).json()).toMatchObject({ inserted: 2, errorCount: 1 });
    await bindGtin(db, { orderId, size: b.size, color: b.color, gtin14, mpBarcode: "0000123456789" });
    await db.order.update({ where: { id: orderId }, data: { matrixJson: [{ size: b.size, color: b.color, qty: 1 }] } });
    await db.bundle.update({ where: { id: b.id }, data: { qtyCurrent: 1 } });
    const qrToken = b.qrToken;
    for (const operationKey of keys) await recordWork(db, { tenantId, userId: worker.id }, {
      qrToken, operationKeys: [operationKey], clientEventId: randomUUID(),
    });
    const result = await db.$transaction(tx => pack(tx, tenantId, {
      action: "reserve", qrToken, count: 1, date: "2026-12-17", composition: "Хлопок", height: "40",
    }));
    await db.$transaction(tx => pack(tx, tenantId, { action: "verify", qrToken, boxCode: "А-01", scan: result.card.printed[0]!.kizCi }));
    const notices = await db.clientNotice.findMany({ orderBy: { createdAt: "asc" } });
    expect(notices.map(n => n.event)).toEqual(["half", "sewn", "packed"]);
    const fake = async (target: string, text: string) => { expect(target).toBe(String(chat)); messages.push(text); };
    await deliver(notices[2]!, fake);
    expect(messages.at(-1)).toContain("type=registry");
    expect(messages.every(text => text.endsWith(footer))).toBe(true);
    expect((await orders(db, client.id))[0]).toMatchObject({ sewn: 100, packed: 100, verified: 100 });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await (await file(client.portalToken)).arrayBuffer());
    expect(book.worksheets).toHaveLength(1);
    expect(book.worksheets[0]!.rowCount).toBe(2);
    expect(book.worksheets[0]!.getCell("A2").value).toBe("А-01");
    const pdf = await PDFDocument.load(await (await file(client.portalToken, "pdf")).arrayBuffer());
    expect(pdf.getPageCount()).toBeGreaterThan(0);
    await db.tenant.update({ where: { id: tenantId }, data: { subscriptionUntil: new Date(0) } });
    expect((await file(client.portalToken)).status).toBe(404);
    await db.tenant.update({ where: { id: tenantId }, data: { subscriptionUntil: null } });
    const next = await rotate(db, client.id);
    expect((await file(client.portalToken)).status).toBe(404);
    expect((await upload(client.portalToken)).status).toBe(404);
    expect((await file(next.portalToken, "xlsx")).status).toBe(200);
    const count = messages.length;
    await deliver(notices[0]!, fake);
    expect(messages).toHaveLength(count);
    await send("Мои заказы");
    expect(messages.at(-1)).not.toContain("Блуза");
  } finally {
    await db.kizPool.deleteMany();
    await db.orderGtinMap.deleteMany();
    await cleanup();
  }
}, 45000);
