import { compare, hash, truncates } from "bcryptjs";
import { z } from "zod";
import { email, password } from "@/lib/auth/accounts";
import { AccessError, checkOwner, endpoint, limit } from "@/lib/auth/http";
import { endSession } from "@/lib/auth/session";

export const POST = endpoint(async request => {
  const { session, db } = await checkOwner();
  const input = z.object({
    currentPassword: z.string().min(1).refine(value => !truncates(value)),
    email, password, repeat: z.string(),
  }).strict().parse(await request.json());
  if (input.password !== input.repeat) throw new AccessError("Новые пароли не совпадают.");
  if (input.password === input.currentPassword) throw new AccessError("Выберите другой пароль.");
  const attempt = await limit("owner-password:" + session.userId);
  const where = { id: session.userId, role: session.role, sessionVersion: session.sessionVersion, isActive: true };
  const user = await db.user.findUnique({ where, select: { passwordHash: true } });
  if (!user?.passwordHash || !await compare(input.currentPassword, user.passwordHash)) {
    throw new AccessError("Неверный текущий пароль.", 403);
  }
  await attempt.success();
  await db.user.update({ where, data: {
    email: input.email, passwordHash: await hash(input.password, 12), sessionVersion: { increment: 1 },
  } });
  await endSession();
});
