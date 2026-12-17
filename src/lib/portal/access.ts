import { randomBytes } from "node:crypto";
import { getSystemPrisma, getTenantPrisma, type TenantDb, type Transaction } from "@/lib/db";
import { quotas } from "@/lib/billing/quotas";

export const tokenPattern = /^[\w-]{32,64}$/;
export function portalUrl(token: string) {
  return new URL("/portal/" + token, process.env.APP_URL).href;
}

export async function identify(key: { portalToken: string } | { tgChatId: bigint }) {
  if ("portalToken" in key && !tokenPattern.test(key.portalToken)) return null;
  // Как при входе по почте, системный поиск возвращает только идентификатор цеха.
  const ref = await getSystemPrisma().client.findUnique({ where: key, select: { tenantId: true } });
  if (!ref) return null;
  return { db: getTenantPrisma(ref.tenantId), tenantId: ref.tenantId };
}

export async function authorized(tx: Transaction, key: { portalToken: string } | { tgChatId: bigint }) {
  const client = await tx.client.findUnique({ where: key, select: {
    id: true, portalToken: true, name: true, tgChatId: true,
    tenant: { select: { name: true, planTier: true, subscriptionUntil: true } },
  } });
  if (!client || !quotas(client.tenant).portal) return null;
  return client;
}

export async function rotate(db: TenantDb, id: string) {
  return db.client.update({ where: { id }, data: { portalToken: randomBytes(32).toString("base64url"), tgChatId: null },
    select: { portalToken: true } });
}
