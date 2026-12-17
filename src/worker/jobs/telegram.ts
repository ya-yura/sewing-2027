import type { Api } from "grammy";
import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { getSystemPrisma, getTenantPrisma } from "@/lib/db";
import { authorized, portalUrl } from "@/lib/portal/access";
import { binding } from "@/lib/telegram/events";
import { footer } from "@/lib/telegram/bot";

type Notice = { tenantId: string; id: string };
const messages: Record<string, string> = {
  cut: "Раскрой завершён.", half: "Пошив выполнен на 50%.", sewn: "Пошив выполнен на 100%.",
  packed: "Упаковка и верификация КИЗ завершены.",
};

export async function deliver({ tenantId, id }: Notice, send: (chat: string, text: string) => Promise<unknown>) {
  const db = getTenantPrisma(tenantId);
  const event = await db.clientNotice.findUnique({ where: { id, processedAt: null },
    include: { client: { select: { portalToken: true } } } });
  if (!event) return;
  const { clientId, sourceId } = event;
  const client = await authorized(db, { portalToken: event.client.portalToken });
  if (client?.tgChatId && client.id === clientId && event.binding === binding(client.portalToken)) {
    let text: string;
    if (event.event === "receipt") {
      const doc = await db.m15Receipt.findUniqueOrThrow({ where: { id: sourceId, clientId }, select: { docNumber: true } });
      text = "Принята ткань по М-15 № " + doc.docNumber + ".";
    } else {
      const order = await db.order.findUniqueOrThrow({ where: { id: sourceId, clientId }, select: { orderNumber: true } });
      text = "Заказ № " + order.orderNumber + ". " + messages[event.event];
      if (event.event === "packed") text += "\nРеестр КИ " + portalUrl(client.portalToken) + "/download?type=registry&orderId=" + sourceId;
    }
    await send(String(client.tgChatId), text + "\n\n" + footer);
  }
  await db.clientNotice.update({ where: { id }, data: { processedAt: new Date() } });
}

export function startNotifications(connection: Redis, api: Pick<Api, "sendMessage">) {
  const name = "tg-notify-queue";
  const queue = new Queue<Notice>(name, { connection, defaultJobOptions: {
    attempts: 5, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: true, removeOnFail: { age: 3600 },
  } });
  const worker = new Worker<Notice>(name, job => deliver(job.data, (chat, text) =>
    api.sendMessage(chat, text, { link_preview_options: { is_disabled: true } })), { connection,
    limiter: { max: 1, duration: 1100 } });
  const failed = () => console.error("Ошибка очереди уведомлений заказчиков.");
  queue.on("error", failed);
  worker.on("error", failed);
  worker.on("failed", failed);
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  async function poll() {
    try {
      // Системный реестр даёт только идентификаторы цехов для маршрутизации воркера.
      const tenants = await getSystemPrisma().tenant.findMany({ select: { id: true } });
      for (const { id: tenantId } of tenants) {
        if (stopped) return;
        const pending = await getTenantPrisma(tenantId).clientNotice.findMany({ where: { processedAt: null },
          select: { id: true }, orderBy: { createdAt: "asc" }, take: 100 });
        if (pending.length) await queue.addBulk(pending.map(({ id }) => ({ name: "notify", data: { tenantId, id }, opts: { jobId: id } })));
      }
    } catch { failed(); }
    finally { if (!stopped) timer = setTimeout(poll, 10000); }
  }
  void poll();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await Promise.all([worker.close(), queue.close()]);
  };
}
