import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { getTenantPrisma } from "@/lib/db";
import { firstShift } from "@/lib/first-shift";
import { sewingShop } from "./terminal-fixture";

it("учитывает работу только своего цеха и отличает пачку от начисления", async () => {
  const shop = await sewingShop();
  try {
    await shop.bundle(1);
    expect(await firstShift(shop.db)).toEqual({
      client: true, model: false, order: true, stock: false, staff: true, cut: true, scan: false,
    });
    const empty = await firstShift(getTenantPrisma(randomUUID()));
    expect(Object.values(empty).every(value => !value)).toBe(true);
  } finally { await shop.cleanup(); }
}, 30000);
