// Запуск в контейнере обслуживания из корня /app через node --import tsx --input-type=module.
import assert from "node:assert/strict";
import { getSystemPrisma, getTenantPrisma } from "./src/lib/db.ts";

const run = process.env.CHECK_RUN;
assert.match(run, /^[a-f0-9]{32}$/);
const registry = getSystemPrisma();
try {
  for (const suffix of ["a", "b"]) {
    const email = "check-" + run + suffix + "@example.invalid";
    const ref = await registry.user.findUnique({ where: { email }, select: { tenantId: true } });
    if (!ref) continue;
    const db = getTenantPrisma(ref.tenantId);
    await db.$transaction(async tx => {
      const shop = await tx.tenant.findFirstOrThrow({ where: { name: "QA-" + run + suffix, inn: "0000000000", planTier: "PRO" } });
      assert.equal(shop.id, ref.tenantId);
      assert.equal(await tx.user.count(), 1);
      const owner = await tx.user.findFirstOrThrow({ where: { role: "OWNER", email } });
      await tx.client.deleteMany({ where: { name: { in: ["Client-" + run + suffix, "Denied-" + run] } } });
      assert.equal(await tx.client.count(), 0);
      await tx.auditLog.deleteMany({ where: { actorUserId: owner.id, action: { in: ["PERSONAL_DATA_CONSENT", "OFFER_AND_PROCESSING_ACCEPTED"] } } });
      assert.equal(await tx.auditLog.count(), 0);
      await tx.user.delete({ where: { id: owner.id } });
      await tx.tenant.delete({ where: { id: shop.id } });
    });
  }
  console.log("Проверочные предприятия удалены");
} finally {
  await registry.$disconnect();
}
