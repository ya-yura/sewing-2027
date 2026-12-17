import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { getSystemPrisma, getTenantPrisma } from "@/lib/db";
import { authRedis } from "@/lib/redis";
import { current, endSession, startSession, touchSession } from "@/lib/auth/session";
import { GET as badges } from "../../app/api/employees/badges/route";
import { POST as profile } from "../../app/api/profile/route";
import { POST as account } from "../../app/api/profile/account/route";
import { POST as register } from "../../app/api/auth/register/route";
import { byPassword } from "@/lib/auth/accounts";
import { hash } from "bcryptjs";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => ({ value: jar.get(name) }),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

const tenantId = randomUUID();
const db = getTenantPrisma(tenantId);

afterAll(async () => {
  await endSession();
  authRedis().disconnect();
  await db.user.deleteMany();
  await db.tenant.deleteMany();
  await getSystemPrisma().$disconnect();
});

it("проверяет подпись, отзыв сессии, роль и тариф на сервере", async () => {
  await db.tenant.create({ data: { id: tenantId, name: "Проверка сессии", inn: "1234567890" } });
  const employee = await db.user.create({ data: { tenantId, fullName: "Сотрудник", role: "PACKER_QC" } });
  await startSession(employee, true);
  const cookie = jar.get("shop_session")!;
  const key = "access:session:" + cookie.split(".")[0];
  expect(await authRedis().ttl(key)).toBeGreaterThanOrEqual(14);
  expect(await touchSession()).toBe(1);
  expect((await current())?.rights.kiz).toBe(false);
  await db.tenant.update({ where: { id: tenantId }, data: { planTier: "PRO" } });
  expect((await current())?.rights.kiz).toBe(true);
  expect((await badges(new Request("http://localhost/api/employees/badges"))).status).toBe(403);
  const request = () => new Request(new URL("/api/profile", process.env.APP_URL), {
    method: "POST", headers: { origin: new URL(process.env.APP_URL!).origin, "content-type": "application/json" },
    body: JSON.stringify({ tenantId: randomUUID(), name: "Чужой цех", inn: "1234567890", hideContractPrice: true }),
  });
  expect((await profile(request())).status).toBe(403);
  jar.set("shop_session", cookie.slice(0, -1) + (cookie.endsWith("a") ? "b" : "a"));
  expect(await current()).toBeNull();
  jar.set("shop_session", cookie);
  await db.user.update({ where: { id: employee.id }, data: { sessionVersion: { increment: 1 } } });
  expect(await current()).toBeNull();
  expect(await touchSession()).toBeFalsy();
  const owner = await db.user.create({ data: { tenantId, fullName: "Владелец", role: "OWNER" } });
  await startSession(owner);
  expect(await authRedis().exists(key)).toBe(0);
  expect((await current())?.rights.portal).toBe(true);
  expect((await profile(request())).status).toBe(400);
  const saved = jar.get("shop_session")!;
  await endSession();
  jar.set("shop_session", saved);
  expect(await current()).toBeNull();
});

it("закрывает регистрацию и отзывает все сеансы после смены доступа владельца", async () => {
  const post = (data: object) => new Request(new URL("/api/profile/account", process.env.APP_URL), {
    method: "POST", headers: { origin: new URL(process.env.APP_URL!).origin, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  vi.stubEnv("REGISTRATION_CLOSED", "1");
  try {
    expect((await register(post({}))).status).toBe(403);
  } finally {
    vi.unstubAllEnvs();
  }
  const initial = randomUUID();
  const password = randomUUID();
  const email = randomUUID() + "@example.test";
  const data = { email, currentPassword: initial, password, repeat: password };
  expect((await account(post(data))).status).toBe(403);
  await db.tenant.upsert({ where: { id: tenantId }, update: {}, create: { id: tenantId, name: "Цех", inn: "" } });
  const user = await db.user.create({ data: { tenantId, fullName: "Владелец", role: "OWNER", passwordHash: await hash(initial, 12) } });
  await startSession(user);
  const old = jar.get("shop_session")!;
  jar.clear();
  await startSession(user);
  expect((await account(post({ ...data, currentPassword: "ошибка" }))).status).toBe(403);
  expect((await account(post({ ...data, repeat: initial }))).status).toBe(400);
  expect((await account(post(data))).status).toBe(200);
  expect(await current()).toBeNull();
  jar.set("shop_session", old);
  expect(await current()).toBeNull();
  expect(await byPassword(email, initial)).toBeNull();
  expect(await byPassword(email, password)).toMatchObject({ id: user.id });
});
