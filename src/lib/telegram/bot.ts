import { Bot, Keyboard, type Context } from "grammy";
import { authorized, identify, portalUrl } from "@/lib/portal/access";
import { orders, stock } from "@/lib/portal/data";

export const footer = "Работает на ШвейПоток";
const buttons = ["Мои заказы", "Остатки моей ткани", "Ссылка на веб-портал"] as const;
const keyboard = new Keyboard().text(buttons[0]).text(buttons[1]).row().text(buttons[2]).resized();
const denied = "Нет доступа. Запросите новое приглашение у цеха.";

async function reply(ctx: Context, lines: string[]) {
  let text = "";
  for (const line of lines) {
    if (text.length + line.length > 3900) {
      await ctx.reply(text + "\n" + footer, { link_preview_options: { is_disabled: true } });
      text = "";
    }
    text += line + "\n";
  }
  await ctx.reply(text + "\n" + footer, { reply_markup: keyboard, link_preview_options: { is_disabled: true } });
}

export function createBot(token: string, transport?: typeof fetch) {
  const bot = new Bot(token, transport ? { client: { fetch: transport } } : {});
  const direct = bot.chatType("private");
  direct.command("start", async ctx => {
    const key = { portalToken: ctx.match.trim() };
    const ref = await identify(key);
    if (!ref) return reply(ctx, [denied]);
    const tgChatId = BigInt(ctx.chat.id);
    try {
      const connected = await ref.db.$transaction(async tx => {
        const client = await authorized(tx, key);
        if (!client) return false;
        const result = await tx.client.updateMany({ where: {
          id: client.id, ...key, OR: [{ tgChatId: null }, { tgChatId }],
        }, data: { tgChatId } });
        return result.count === 1;
      });
      return reply(ctx, [connected ? "Заказчик подключён. Выберите раздел." : denied]);
    } catch (reason) {
      if (reason instanceof Error && "code" in reason && reason.code === "P2002") return reply(ctx, [denied]);
      throw reason;
    }
  });
  direct.on("message:text", async ctx => {
    const key = { tgChatId: BigInt(ctx.chat.id) };
    const ref = await identify(key);
    if (!ref) return reply(ctx, [denied]);
    const client = await authorized(ref.db, key);
    if (!client) return reply(ctx, [denied]);
    const text = ctx.message.text;
    if (text === buttons[0] || text === "/orders") {
      const rows = await orders(ref.db, client.id);
      return reply(ctx, rows.length ? rows.map(o => `№ ${o.number} · ${o.model}\nРаскрой ${o.cut}% · Пошив ${o.sewn}% · Упаковка ${o.packed}% · КИЗ ${o.verified}%`) : ["Заказов пока нет."]);
    }
    if (text === buttons[1] || text === "/stock") {
      const rows = await stock(ref.db, client.id);
      return reply(ctx, rows.length ? rows.map(r => `№ ${r.roll} · ${r.material} · ${r.color} · ${r.remaining}`) : ["Свободных остатков нет."]);
    }
    if (text === buttons[2] || text === "/portal") return reply(ctx, [portalUrl(client.portalToken)]);
    return reply(ctx, ["Выберите раздел."]);
  });
  return bot;
}
