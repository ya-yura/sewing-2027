import { randomUUID } from "node:crypto";
import { z } from "zod";
import { hash } from "bcryptjs";
import { getTenantPrisma } from "./db";
import { canActivate, quotas } from "./billing/quotas";
import { pinCredentials } from "./auth/credentials";
import { AccessError } from "./auth/http";
import { email, password, pin } from "./auth/accounts";
import { staff } from "./auth/rbac";

export const employeeInput = z.object({
  id: z.uuid().optional(),
  fullName: z.string().trim().min(1).max(120),
  employeeNumber: z.string().trim().min(1).max(24).toUpperCase(),
  role: z.enum(["TECHNOLOGIST", "CUTTER", "PACKER_QC", "SEAMSTRESS"]),
  pin: pin.or(z.literal("")).default(""),
  isActive: z.boolean(),
}).strict().refine(data => data.id || data.pin);

export const employeeAccess = z.object({ id: z.uuid(), email, password }).strict();

export async function saveEmployee(tenantId: string, input: z.infer<typeof employeeInput>) {
  const { id, pin, ...fields } = input;
  const credentials = pin ? await pinCredentials(tenantId, pin) : {};
  const db = getTenantPrisma(tenantId);
  // Сериализация защищает и создание, и повторное включение на последнем месте.
  await db.$transaction(async tx => {
    const previous = id ? await tx.user.findUniqueOrThrow({
      where: { id, ...staff }, select: { isActive: true, role: true },
    }) : null;
    if (fields.isActive && !previous?.isActive) {
      const shop = await tx.tenant.findFirstOrThrow({ select: {
        planTier: true, subscriptionUntil: true,
        _count: { select: { users: { where: { ...staff, isActive: true } } } },
      } });
      if (!canActivate(quotas(shop), shop._count.users)) throw new AccessError("Достигнут лимит активных сотрудников тарифа.", 409);
    }
    if (!id) {
      await tx.user.create({ data: { ...fields, ...credentials, tenantId, badgeToken: randomUUID() } });
      return;
    }
    const rotate = pin || !fields.isActive || previous?.role !== fields.role;
    await tx.user.update({ where: { id, ...staff }, data: {
      ...fields, ...credentials, sessionVersion: { increment: 1 },
      ...(rotate ? { badgeToken: randomUUID() } : {}),
      ...(fields.role === "SEAMSTRESS" ? { email: null, passwordHash: null } : {}),
    } });
  }, { isolationLevel: "Serializable" });
}

export async function setEmailAccess(tenantId: string, input: z.infer<typeof employeeAccess>) {
  await getTenantPrisma(tenantId).user.update({
    where: { id: input.id, role: { notIn: ["OWNER", "SEAMSTRESS"] } },
    data: { email: input.email, passwordHash: await hash(input.password, 12), sessionVersion: { increment: 1 } },
  });
}
