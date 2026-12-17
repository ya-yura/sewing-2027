import { createHash } from "node:crypto";
import { quotas } from "@/lib/billing/quotas";
import type { Transaction } from "@/lib/db";
import { orders } from "@/lib/portal/data";

export const binding = (token: string) => createHash("sha256").update(token).digest("hex");
type Stage = "receipt" | "cut" | "sewing" | "packing";

// Фиксируем событие вместе с операцией. В очередь попадает только идентификатор после COMMIT.
export async function milestones(tx: Transaction, tenantId: string, clientId: string, sourceId: string, stage: Stage) {
  const client = await tx.client.findFirst({ where: { id: clientId, tgChatId: { not: null } },
    select: { portalToken: true, tenant: { select: { planTier: true, subscriptionUntil: true } } } });
  if (!client || !quotas(client.tenant).portal) return;
  const events: string[] = [];
  if (stage === "receipt") events.push("receipt");
  else {
    // Параллельные последние пачки должны увидеть результаты друг друга.
    await tx.order.update({ where: { id: sourceId, clientId }, data: { bundleSequence: { increment: 0 } }, select: { id: true } });
    const [order] = await orders(tx, clientId, sourceId);
    if (!order) return;
    if (stage === "cut" && order.cut === 100) events.push("cut");
    if (stage === "sewing") {
      if (order.sewn >= 50) events.push("half");
      if (order.sewn === 100) events.push("sewn");
    }
    if (stage === "packing" && order.packed === 100 && order.verified === 100) events.push("packed");
  }
  if (events.length) await tx.clientNotice.createMany({
    data: events.map((event, index) => ({ event, sourceId, tenantId, clientId,
      binding: binding(client.portalToken), createdAt: new Date(Date.now() + index) })),
    skipDuplicates: true,
  });
}
