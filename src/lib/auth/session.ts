import { randomBytes, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { UserRole } from "@/generated/prisma/enums";
import { getTenantPrisma } from "../db";
import { authRedis } from "../redis";
import { digest } from "./credentials";
import { permissions, type WorkspaceRight } from "./rbac";
import { quotas } from "../billing/quotas";
import { idleSeconds } from "./terminal";

const schema = z.object({
  userId: z.uuid(), tenantId: z.uuid(), role: z.enum(UserRole),
  isTerminalMode: z.boolean(), sessionVersion: z.number().int(),
});
type Session = z.infer<typeof schema>;
const cookie = "shop_session";
const lifetime = 12 * 3600;

async function sessionKey() {
  const token = (await cookies()).get(cookie)?.value;
  if (!token || !/^[\w-]{43}\.[\w-]{43}$/.test(token)) return null;
  const id = token.slice(0, 43);
  const mac = digest("session:" + id);
  return timingSafeEqual(Buffer.from(mac), Buffer.from(token.slice(44))) ? "access:session:" + id : null;
}

export async function startSession(user: { id: string; tenantId: string; role: UserRole; sessionVersion: number }, isTerminalMode = false) {
  const id = randomBytes(32).toString("base64url");
  const session: Session = { userId: user.id, tenantId: user.tenantId, role: user.role,
    sessionVersion: user.sessionVersion, isTerminalMode };
  const old = await sessionKey();
  const redis = authRedis();
  await redis.set("access:session:" + id, JSON.stringify(session), "EX", isTerminalMode ? idleSeconds : lifetime);
  if (old) await redis.del(old);
  (await cookies()).set(cookie, id + "." + digest("session:" + id), {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: lifetime,
    secure: process.env.APP_URL?.startsWith("https:") || process.env.NODE_ENV === "production",
  });
}

export async function endSession() {
  const key = await sessionKey();
  if (key) await authRedis().del(key);
  (await cookies()).delete(cookie);
}

export async function sessionSeconds() {
  const key = await sessionKey();
  return key ? Math.max(0, await authRedis().ttl(key)) : 0;
}

async function readSession() {
  const key = await sessionKey();
  if (!key) return null;
  const raw = await authRedis().get(key);
  if (!raw) return null;
  const session = schema.parse(JSON.parse(raw));
  const db = getTenantPrisma(session.tenantId);
  const where = { id: session.userId, isActive: true, role: session.role, sessionVersion: session.sessionVersion };
  return { key, session, db, where };
}

export const current = cache(async () => {
  const access = await readSession();
  if (!access) return null;
  const { db, session, where } = access;
  const user = await db.user.findUnique({
    where,
    select: { fullName: true, tenant: true },
  });
  if (!user) return null;
  const shop = user.tenant;
  const rights = permissions(session.role, shop.hideContractPrice);
  const plan = quotas(shop);
  return { session, db, shop, plan, fullName: user.fullName,
    rights: { ...rights, kiz: rights.kiz && plan.kiz, manageKiz: rights.manageKiz && plan.kiz, portal: rights.portal && plan.portal } };
});

export async function touchSession(verified?: Session) {
  const session = verified ?? (await current())?.session;
  if (!session?.isTerminalMode) return false;
  const key = await sessionKey();
  return key && await authRedis().expire(key, idleSeconds);
}

export async function cabinet() {
  const context = await current();
  if (!context) redirect("/login");
  return context;
}

export async function owner() {
  return workspace("manageShop");
}

export async function workspace(right: WorkspaceRight) {
  const context = await cabinet();
  if (!context.rights[right]) redirect("/dashboard");
  return context;
}
