import { z } from "zod";
import type { KizStatus } from "@/generated/prisma/enums";
import { AccessError } from "@/lib/auth/http";
import type { Transaction } from "@/lib/db";
import { matrixSchema } from "@/lib/order-input";
import type { KizCode } from "./parser";

export const binding = z.strictObject({
  orderId: z.uuid(), gtin14: z.string().regex(/^\d{14}$/),
  ...matrixSchema.element.pick({ color: true, size: true }).shape,
  mpBarcode: z.string().trim().regex(/^[\x20-\x7e]{1,80}$/),
});

export async function insertCodes(tx: Transaction, tenantId: string, orderId: string, codes: KizCode[]) {
  await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { id: true } });
  if (!codes.length) return 0;
  // Порядок блокировок одинаков для пересекающихся загрузок.
  const gtins = [...new Set(codes.map(row => row.gtin14))].sort();
  const created = await tx.orderGtinMap.createManyAndReturn({
    data: gtins.map(gtin14 => ({ tenantId, orderId, gtin14 })), select: { id: true }, skipDuplicates: true,
  });
  const sorted = [...codes].sort((a, b) => a.kizCi < b.kizCi ? -1 : a.kizCi > b.kizCi ? 1 : 0);
  let count = 0;
  for (let i = 0; i < sorted.length; i += 1000) {
    const saved = await tx.kizPool.createMany({
      data: sorted.slice(i, i + 1000).map(code => ({ ...code, orderId, tenantId })), skipDuplicates: true,
    });
    count += saved.count;
  }
  // Дубликаты из другого заказа не должны оставлять пустые GTIN в этом заказе.
  if (count < codes.length) {
    for (let i = 0; i < created.length; i += 1000) {
      const ids = created.slice(i, i + 1000).map(row => row.id);
      await tx.orderGtinMap.deleteMany({ where: { id: { in: ids }, orderId, kizCodes: { none: {} } } });
    }
  }
  return count;
}

export async function bindGtin(tx: Transaction, input: z.output<typeof binding>) {
  const { orderId, gtin14, color, size, mpBarcode } = input;
  // Сериализуем конкурирующие привязки разных GTIN одного варианта.
  const order = await tx.order.update({ where: { id: orderId }, data: { bundleSequence: { increment: 0 } }, select: { matrixJson: true } });
  if (await tx.orderGtinMap.findFirst({ where: { orderId, color, size } })) {
    throw new AccessError("К этому цвету и размеру уже привязан GTIN.", 409);
  }
  if (!matrixSchema.parse(order.matrixJson).some(row => row.color === color && row.size === size)) {
    throw new AccessError("Такого сочетания цвета и размера нет в плане заказа.");
  }
  const saved = await tx.orderGtinMap.updateMany({
    where: { orderId, gtin14, color: null, size: null, kizCodes: { some: {} } },
    data: { color, size, mpBarcode },
  });
  if (!saved.count) throw new AccessError("GTIN отсутствует в пуле или уже привязан. Обновите страницу.", 409);
}

const empty = () => ({ loaded: 0, FREE: 0, PRINTED: 0, VERIFIED: 0, DAMAGED: 0 });
type Totals = ReturnType<typeof empty>;
type Variant = { color: string | null; size: string | null };
type Mapping = Variant & { gtin14: string; mpBarcode: string | null };

export function summarize(mappings: Mapping[], counts: { gtin14: string; status: KizStatus; _count: number }[]) {
  const byGtin = new Map<string, Totals>();
  for (const { gtin14, status, _count } of counts) {
    const totals = byGtin.get(gtin14) ?? empty();
    totals.loaded += _count;
    totals[status] += _count;
    byGtin.set(gtin14, totals);
  }
  const variants = new Map<string, Variant & Totals>();
  const rows = mappings.flatMap(mapping => {
    const totals = byGtin.get(mapping.gtin14);
    if (!totals) return [];
    const { color, size } = mapping;
    const key = JSON.stringify([color, size]);
    const group = variants.get(key) ?? { color, size, ...empty() };
    for (const field of Object.keys(totals) as (keyof Totals)[]) group[field] += totals[field];
    variants.set(key, group);
    return [{ ...mapping, loaded: totals.loaded }];
  });
  return { rows, variants: [...variants.values()] };
}

export async function pool(tx: Transaction, orderId: string) {
  const order = await tx.order.findUnique({
    where: { id: orderId }, select: {
      orderNumber: true, matrixJson: true, gtinMaps: {
        select: { color: true, size: true, gtin14: true, mpBarcode: true }, orderBy: { gtin14: "asc" },
      },
    },
  });
  if (!order) return null;
  const counts = await tx.kizPool.groupBy({ by: ["gtin14", "status"], where: { orderId }, _count: true });
  return { number: order.orderNumber, matrix: matrixSchema.parse(order.matrixJson), ...summarize(order.gtinMaps, counts) };
}
export type Pool = NonNullable<Awaited<ReturnType<typeof pool>>>;
