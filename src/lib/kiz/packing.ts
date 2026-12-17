import { z } from "zod";
import { milestones } from "@/lib/telegram/events";
import { AccessError } from "@/lib/auth/http";
import { lockFreeCodes, type Transaction } from "@/lib/db";
import { snapshotSchema, workingStatuses } from "@/lib/order-input";

export const stop = "СТОП! ПЕРЕСОРТ ИЛИ ДУБЛЬ!";
export const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("open"), qrToken: z.uuid() }),
  z.strictObject({ action: z.literal("verify"), qrToken: z.uuid(), scan: z.string().max(512),
    boxCode: z.string().trim().min(1).max(64).refine(value => !/\p{Cc}/u.test(value)) }),
  z.strictObject({ action: z.literal("damage"), qrToken: z.uuid(), id: z.uuid() }),
  z.strictObject({ action: z.enum(["reserve", "reprint"]), qrToken: z.uuid(),
    composition: z.string().trim().min(1).max(80).refine(value => !/\p{Cc}/u.test(value)),
    date: z.iso.date(), height: z.enum(["40", "60"]), count: z.int().positive() }),
]);
type Input = z.output<typeof requestSchema>;

async function inspect(tx: Transaction, qrToken: string) {
  const bundle = await tx.bundle.findUniqueOrThrow({ where: { qrToken }, select: {
    id: true, orderId: true, status: true, bundleCode: true, color: true, size: true, qtyCurrent: true,
    order: { select: { orderNumber: true, techSnapshotJson: true } },
    workLogs: { select: { operationKey: true } },
  } });
  const { orderId, size, color, status, qtyCurrent } = bundle;
  if (!qtyCurrent || status === "WRITTEN_OFF" || status === "SPLIT") throw new AccessError("Пачка списана или разделена.", 409);
  const snapshot = snapshotSchema.parse(bundle.order.techSnapshotJson);
  if (workingStatuses.includes(status)) {
    const done = new Set(bundle.workLogs.map(log => log.operationKey));
    const missing = snapshot.operations.find(op => op.isRequired && ["SEWING", "FINISHING"].includes(op.stage) && !done.has(op.operationKey));
    if (missing) throw new AccessError("Не завершена операция «" + missing.name + "». Верните пачку в цех.", 409);
  }
  const maps = await tx.orderGtinMap.findMany({ where: { orderId, size, color }, take: 2 });
  const map = maps[0];
  if (maps.length !== 1 || !map?.mpBarcode) {
    throw new AccessError("Печать заблокирована. Технологу нужно проверить единственную привязку GTIN и штрихкод для " + color + " · " + size + ".", 409);
  }
  return { id: bundle.id, orderId, size, color, qtyCurrent, status, gtin14: map.gtin14, mpBarcode: map.mpBarcode,
    model: snapshot.modelName, number: bundle.order.orderNumber, code: bundle.bundleCode };
}

export async function pack(tx: Transaction, tenantId: string, input: Input) {
  const { action, qrToken } = input;
  if (action !== "open" && action !== "reprint") {
    // Блокировка одной пачки до чтения счётчиков. Другие пачки резервируют параллельно.
    const updated = await tx.bundle.updateMany({
      where: { qrToken, status: { in: action === "reserve" ? [...workingStatuses, "QC_PASSED"] : ["QC_PASSED"] } },
      data: { qtyCurrent: { increment: 0 } },
    });
    if (!updated.count) throw new AccessError(action === "verify" ? stop : "Пачка закрыта или недоступна.", 409);
  }
  const card = await inspect(tx, qrToken);
  const { orderId, id: bundleId, gtin14, qtyCurrent, size } = card;
  const where = { orderId, bundleId, gtin14 };
  if (action === "damage" || action === "verify") {
    const filter = action === "damage" ? { id: input.id } : {
      kizCi: input.scan.replace(/^(?:\]d2)?\x1d?/i, "").slice(0, 31),
    };
    const updated = await tx.kizPool.updateMany({
      where: { ...where, ...filter, status: "PRINTED" },
      data: action === "damage" ? { status: "DAMAGED" } : { status: "VERIFIED", boxCode: input.boxCode },
    });
    if (updated.count !== 1) throw new AccessError(stop, 409);
  }
  const verified = await tx.kizPool.count({ where: { ...where, status: "VERIFIED" } });
  const printed = await tx.kizPool.findMany({ where: { ...where, status: "PRINTED" },
    select: { id: true, kizCi: true }, orderBy: { id: "asc" } });
  const remaining = qtyCurrent - verified - printed.length;
  const damaged = await tx.kizPool.count({ where: { ...where, status: "DAMAGED" } });
  let ids: string[] = [];
  if (action === "reserve") {
    const count = damaged ? Math.min(1, remaining) : remaining;
    if (card.status !== "QC_PASSED") await tx.bundle.update({ where: { id: bundleId }, data: { status: "QC_PASSED" } });
    if (input.count !== count || !count) throw new AccessError("Остаток изменился. Отсканируйте пачку заново.", 409);
    const rows = await lockFreeCodes(tx, tenantId, orderId, gtin14, count);
    if (rows.length !== count) throw new AccessError(`Не хватает КИЗ для размера ${size}: свободно ${rows.length} из ${count}`, 409);
    ids = rows.map(row => row.id);
    for (let i = 0; i < count; i += 1000) {
      const group = ids.slice(i, i + 1000);
      const saved = await tx.kizPool.updateMany({
        where: { id: { in: group }, orderId, gtin14, bundleId: null, status: "FREE" }, data: { status: "PRINTED", bundleId },
      });
      if (saved.count !== group.length) throw new AccessError("Резерв изменился. Повторите.", 409);
    }
    card.status = "QC_PASSED";
    for (const row of rows) printed.push({ id: row.id, kizCi: row.kiz_ci });
  }
  if (action === "reprint") {
    if (!printed.length || printed.length !== input.count) throw new AccessError("Список печати изменился.", 409);
    ids = printed.map(row => row.id);
  }
  if (action === "verify" && verified === qtyCurrent) {
    await tx.bundle.update({ where: { id: bundleId }, data: { status: "PACKED", packedAt: new Date() } });
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { clientId: true } });
    await milestones(tx, tenantId, order.clientId, orderId, "packing");
    card.status = "PACKED";
  }
  return { card: { ...card, verified, printed, damaged, qrToken }, ids };
}

export type PackingCard = Awaited<ReturnType<typeof pack>>["card"];
