import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { email } from "../src/lib/auth/accounts";
import { getSystemPrisma, getTenantPrisma } from "../src/lib/db";

// Только из консоли администратора. На вход поступает хеш, пароль на сервере не сохраняется.
async function main() {
  const input = z.object({
    action: z.enum(["init", "reset"]), email,
    passwordHash: z.string().regex(/^\$2[ab]\$12\$[./A-Za-z0-9]{53}$/),
  }).strict().parse(JSON.parse(readFileSync(0, "utf8")));
  const registry = getSystemPrisma();
  if (input.action === "reset") {
    const ref = await registry.user.findUniqueOrThrow({ where: { email: input.email }, select: { tenantId: true } });
    await getTenantPrisma(ref.tenantId).user.update({
      where: { email: input.email, role: "OWNER", isActive: true },
      data: { passwordHash: input.passwordHash, sessionVersion: { increment: 1 } },
    });
    console.log("Пароль обновлён. Старые сеансы отозваны.");
    return;
  }
  if (await registry.tenant.findFirst({ select: { id: true } })) throw new Error();
  const tenantId = randomUUID();
  await getTenantPrisma(tenantId).$transaction(async tx => {
    await tx.tenant.create({ data: { id: tenantId, name: "Мой цех", inn: "", planTier: "FACTORY" } });
    await tx.user.create({ data: { tenantId, role: "OWNER", fullName: "Владелец",
      email: input.email, passwordHash: input.passwordHash } });
  });
  console.log("Создан закрытый кабинет владельца.");
}

main().catch(() => {
  console.error("Не удалось настроить владельца. Проверьте команду, почту, состояние базы и миграции.");
  process.exitCode = 1;
}).finally(() => getSystemPrisma().$disconnect());
