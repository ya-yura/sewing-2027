import { expect, it, vi } from "vitest";
import { permissions } from "@/lib/auth/rbac";
import { canActivate, quotas } from "@/lib/billing/quotas";
import { reserveAttempt } from "@/lib/auth/limiter";

it("владелец управляет цехом и сохраняет доступ к цене при любом флаге", () => {
  expect(permissions("OWNER", true)).toMatchObject({
    manageShop: true, payroll: true, finances: true, contractPriceUnit: true, terminal: false, emailLogin: true,
  });
});

it("технолог видит расценки, договорная цена зависит от настройки", () => {
  expect(permissions("TECHNOLOGIST").contractPriceUnit).toBe(true);
  expect(permissions("TECHNOLOGIST", true)).toMatchObject({
    contractPriceUnit: false, rates: true, manageShop: false, finances: false,
  });
});

it.each(["CUTTER", "PACKER_QC", "SEAMSTRESS"] as const)("ограничивает доступ для %s", role => {
  expect(permissions(role)).toMatchObject({
    contractPriceUnit: false, rates: false, payroll: false, finances: false, manageShop: false, portal: false,
    emailLogin: role !== "SEAMSTRESS", terminal: true, ownWork: role === "SEAMSTRESS", kiz: role === "PACKER_QC",
  });
});

it.each([["START", 15, false], ["PRO", 40, true], ["FACTORY", 100, true]] as const)(
  "граничное место и модули тарифа %s", (planTier, employees, enabled) => {
    const plan = quotas({ planTier, subscriptionUntil: null });
    expect(plan).toEqual({ tier: planTier, employees, portal: enabled, kiz: enabled });
    expect(canActivate(plan, employees - 1)).toBe(true);
    expect(canActivate(plan, employees)).toBe(false);
    expect(canActivate(plan, employees + 1)).toBe(false);
  });

it("выключает платные функции точно в момент окончания PRO", () => {
  const shop = { planTier: "PRO", subscriptionUntil: new Date(5000) } as const;
  expect(quotas(shop, new Date(4999)).kiz).toBe(true);
  expect(quotas(shop, new Date(5000))).toEqual({ tier: "START", employees: 15, kiz: false, portal: false });
});

it("лимитер передаёт единую политику в Redis и освобождает только успешную попытку", async () => {
  const evaluate = vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(null).mockResolvedValueOnce(898);
  const redis = { eval: evaluate };
  const allowed = await reserveAttempt(redis, "pin:shop");
  expect(allowed.retryAfter).toBe(0);
  expect(evaluate).toHaveBeenCalledWith(expect.any(String), 1, "access:attempts:pin:shop", 5, 300, 900, expect.any(String));
  await allowed.success();
  expect(evaluate.mock.calls[1]?.at(-1)).toBe(evaluate.mock.calls[0]?.at(-1));
  const blocked = await reserveAttempt(redis, "pin:shop");
  expect(blocked.retryAfter).toBe(898);
  await blocked.success();
  expect(evaluate).toHaveBeenCalledTimes(3);
});

it("при недоступности Redis проверка ПИН закрыта", async () => {
  await expect(reserveAttempt({ eval: vi.fn().mockRejectedValue(new Error("Нет связи")) }, "pin:shop"))
    .rejects.toThrow("Нет связи");
});
