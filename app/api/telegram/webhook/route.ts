import { timingSafeEqual } from "node:crypto";
import { createBot } from "@/lib/telegram/bot";

let bot: ReturnType<typeof createBot> | undefined;
export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const supplied = Buffer.from(request.headers.get("x-telegram-bot-api-secret-token") ?? "");
  if (!secret || !token || !/^[\w-]{32,256}$/.test(secret) || supplied.length !== secret.length ||
    !timingSafeEqual(supplied, Buffer.from(secret))) return new Response(null, { status: 403 });
  const update = await request.json().catch(() => null);
  if (!Number.isSafeInteger(update?.update_id)) return new Response(null, { status: 400 });
  try {
    bot ??= createBot(token);
    await bot.init();
    await bot.handleUpdate(update);
    return Response.json({ ok: true });
  } catch {
    return new Response(null, { status: 503 });
  }
}
