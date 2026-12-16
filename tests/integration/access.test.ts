import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { getSystemPrisma, getTenantPrisma } from "@/lib/db";
import { registerShop, registration, byTerminal, byPassword } from "@/lib/auth/accounts";
import { employeeInput, saveEmployee, setEmailAccess } from "@/lib/employees";
import { staff } from "@/lib/auth/rbac";

const input = {
  email: randomUUID() + "@example.org", password: randomUUID(), name: "Проверка доступа",
  inn: "1234567890", consent: true, offer: true,
};
let tenantId: string;

afterAll(async () => {
  if (tenantId) {
    const db = getTenantPrisma(tenantId);
    await db.auditLog.deleteMany();
    await db.user.deleteMany();
    await db.tenant.deleteMany();
  }
  await getSystemPrisma().$disconnect();
});

it("требует оба согласия и отклоняет подмену цеха или ИНН физлица", () => {
  for (const change of [{ consent: false }, { offer: false }, { tenantId: randomUUID() }, { inn: "123456789012" }]) {
    expect(registration.safeParse({ ...input, ...change }).success).toBe(false);
  }
  expect(employeeInput.safeParse({ ...input, role: "OWNER" }).success).toBe(false);
});

it("регистрирует цех, проверяет входы, отзыв бейджа и гонку за последнее место", async () => {
  const started = Date.now();
  const owner = await registerShop(registration.parse(input), "127.0.0.1");
  tenantId = owner.tenantId;
  const db = getTenantPrisma(tenantId);
  const shop = await db.tenant.findFirstOrThrow();
  expect(shop.planTier).toBe("PRO");
  expect(shop.subscriptionUntil!.getTime() - started).toBeGreaterThanOrEqual(14 * 86400000);
  expect(shop.subscriptionUntil!.getTime() - Date.now()).toBeLessThanOrEqual(14 * 86400000);
  const logs = await db.auditLog.findMany();
  expect(new Set(logs.map(row => row.action))).toEqual(new Set(["PERSONAL_DATA_CONSENT", "OFFER_AND_PROCESSING_ACCEPTED"]));
  for (const log of logs) {
    expect(log.actorUserId).toBe(owner.id);
    expect(log.ipAddr).toBe("127.0.0.1");
    expect(log.createdAt).toBeInstanceOf(Date);
  }
  expect((await byPassword(input.email, input.password))?.id).toBe(owner.id);
  const person = employeeInput.parse({ fullName: "Сотрудник", employeeNumber: "007", role: "CUTTER", pin: "0012", isActive: true });
  await saveEmployee(tenantId, person);
  const user = await db.user.findFirstOrThrow({ where: staff });
  const auth = { code: shop.terminalCode, isTerminalMode: true };
  expect((await byTerminal({ ...auth, pin: person.pin }))?.id).toBe(user.id);
  expect(await byTerminal({ ...auth, pin: "0013" })).toBeNull();
  expect((await byTerminal({ ...auth, badgeToken: user.badgeToken! }))?.id).toBe(user.id);
  await expect(saveEmployee(tenantId, { ...person, employeeNumber: "008" })).rejects.toMatchObject({ code: "P2002" });
  await expect(saveEmployee(tenantId, { ...person, id: owner.id, pin: "" })).rejects.toMatchObject({ code: "P2025" });
  const email = randomUUID() + "@example.org";
  await setEmailAccess(tenantId, { id: user.id, email, password: input.password });
  expect((await byPassword(email, input.password))?.id).toBe(user.id);
  await saveEmployee(tenantId, { ...person, id: user.id, pin: "", isActive: false });
  expect(await byTerminal({ ...auth, badgeToken: user.badgeToken! })).toBeNull();
  expect(await byPassword(email, input.password)).toBeNull();
  await db.tenant.update({ where: { id: tenantId }, data: { subscriptionUntil: new Date(0) } });
  await db.user.createMany({ data: Array.from({ length: 14 }, () => ({ tenantId, role: "CUTTER" as const, fullName: "Тест" })) });
  const second = await db.user.create({ data: { tenantId, role: "CUTTER", fullName: "Второй", isActive: false } });
  const results = await Promise.allSettled([user.id, second.id].map((id, i) =>
    saveEmployee(tenantId, { ...person, employeeNumber: String(i), id, pin: "" })));
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(await db.user.count({ where: { ...staff, isActive: true } })).toBe(15);
  await expect(saveEmployee(tenantId, { ...person, pin: "1234" })).rejects.toThrow("лимит");
  expect(await byTerminal({ ...auth, badgeToken: user.badgeToken! })).toBeNull();
}, 30000);
