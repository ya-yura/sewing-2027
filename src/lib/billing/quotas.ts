import type { PlanTier } from "@/generated/prisma/enums";

export const plans = {
  START: { employees: 15, kiz: false, portal: false },
  PRO: { employees: 40, kiz: true, portal: true },
  FACTORY: { employees: 100, kiz: true, portal: true },
} satisfies Record<PlanTier, { employees: number; kiz: boolean; portal: boolean }>;

export function quotas(shop: { planTier: PlanTier; subscriptionUntil: Date | null }, now = new Date()) {
  const tier = shop.subscriptionUntil && shop.subscriptionUntil <= now ? "START" : shop.planTier;
  return { tier, ...plans[tier] };
}

export function canActivate(limit: ReturnType<typeof quotas>, activeEmployees: number) {
  return activeEmployees < limit.employees;
}
