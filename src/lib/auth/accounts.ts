import { randomUUID } from "node:crypto";
import { compare, hash, truncates } from "bcryptjs";
import { z } from "zod";
import { getTenantPrisma, getSystemPrisma } from "../db";
import { pinSecret, pinLookup } from "./credentials";
import { permissions, staff } from "./rbac";

export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z.string().min(10).refine(value => !truncates(value));
export const inn = z.string().regex(/^\d{10}$/);
export const pin = z.string().regex(/^\d{4}$/);
export const company = z.object({
  name: z.string().trim().min(1).max(200), inn,
  kpp: z.string().regex(/^(?:\d{4}[0-9A-Z]{2}\d{3})?$/).default(""),
  legalAddress: z.string().trim().max(500).default(""),
});
export const registration = company.extend({
  email, password, consent: z.literal(true), offer: z.literal(true),
}).strict();

export async function registerShop(input: z.infer<typeof registration>, ipAddr: string) {
  const { email, password, name, inn, kpp, legalAddress } = input;
  const tenantId = randomUUID();
  const passwordHash = await hash(password, 12);
  return getTenantPrisma(tenantId).$transaction(async tx => {
    await tx.tenant.create({ data: {
      id: tenantId, name, inn, kpp: kpp || null, legalAddress: legalAddress || null,
      planTier: "PRO", subscriptionUntil: new Date(Date.now() + 14 * 86400000),
    } });
    const owner = await tx.user.create({
      data: { tenantId, fullName: "Владелец", email, passwordHash, role: "OWNER" },
      select: identity,
    });
    await tx.auditLog.createMany({ data: ["PERSONAL_DATA_CONSENT", "OFFER_AND_PROCESSING_ACCEPTED"].map(action => ({
      tenantId, actorUserId: owner.id, entityType: "User", entityId: owner.id, ipAddr, action,
      diffJson: { accepted: true, version: "2026-12-16" },
    })) });
    return owner;
  });
}

const identity = { id: true, tenantId: true, role: true, sessionVersion: true } as const;
const dummy = "$2b$12$4DPXxp1nL6mnDaxDTpvzye4jYk6sNKr6nwlDRTb0JUx8etyX1mZGe";

// До выдачи сессии из общего реестра читаем только идентификатор цеха.
export async function byPassword(email: string, password: string) {
  const ref = await getSystemPrisma().user.findUnique({ where: { email }, select: { tenantId: true } });
  const user = ref && await getTenantPrisma(ref.tenantId).user.findUnique({
    where: { email, isActive: true }, select: { ...identity, passwordHash: true },
  });
  const valid = await compare(password, user?.passwordHash ?? dummy);
  return valid && user?.passwordHash && permissions(user.role).emailLogin ? user : null;
}

export const terminalInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-F0-9]{10}$/),
  isTerminalMode: z.boolean(), pin: pin.optional(), badgeToken: z.uuid().optional(),
}).strict()
  .refine(input => Boolean(input.pin) !== Boolean(input.badgeToken));

export async function byTerminal(input: z.infer<typeof terminalInput>) {
  if (!input.pin && !input.badgeToken) return null;
  const ref = await getSystemPrisma().tenant.findUnique({ where: { terminalCode: input.code }, select: { id: true } });
  const lookup = input.pin ? pinLookup(ref?.id ?? "", input.pin) : undefined;
  const user = ref && await getTenantPrisma(ref.id).user.findFirst({
    where: { isActive: true, ...staff, ...(lookup ? { pinLookup: lookup } : { badgeToken: input.badgeToken }) },
    select: { ...identity, pinHash: true },
  });
  if (lookup && !await compare(pinSecret(lookup), user?.pinHash ?? dummy)) return null;
  return user;
}
