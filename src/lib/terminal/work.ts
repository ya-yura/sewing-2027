import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AccessError } from "@/lib/auth/http";
import type { TenantDb, Transaction } from "@/lib/db";
import { snapshotSchema, workingStatuses } from "@/lib/order-input";
import type { Card, Scan } from "./types";
import { assertOpen } from "@/lib/payroll/period";
import { moscowDate } from "@/lib/payroll/calc";
import { milestones } from "@/lib/telegram/events";

export const token = z.uuid().toLowerCase();
// Не доверяем полям расчёта, включая присланные клиентом сумму, расценку и количество.
export const scanInput = z.object({
  clientEventId: z.uuidv4().toLowerCase(), qrToken: token,
  operationKeys: z.array(token).min(1).max(3).refine(keys => new Set(keys).size === keys.length),
});

const Decimal = Prisma.Decimal;
const open = { status: { in: workingStatuses }, qtyCurrent: { gt: 0 } } satisfies Prisma.BundleWhereInput;
const workSheet = snapshotSchema.pick({ modelName: true, operations: true });
const closedFields = { operationKey: true, scannedAt: true, user: { select: { fullName: true } } } as const;
const cardFields = {
  id: true, orderId: true, qrToken: true, bundleCode: true, color: true, size: true, qtyCurrent: true,
  order: { select: { techSnapshotJson: true } }, workLogs: { select: closedFields },
} as const;
type Bundle = Prisma.BundleGetPayload<{ select: typeof cardFields }>;
type Log = Bundle["workLogs"][number];
const time = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" });

function closed(log: Log) {
  const [first, second] = log.user.fullName.trim().split(/\s+/);
  return { by: first + (second ? " " + second[0] + "." : ""), time: time.format(log.scannedAt) };
}

function payment(rate: string, units: number) {
  return new Decimal(rate).times(String(units)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

function card(bundle: Bundle, snapshot = workSheet.parse(bundle.order.techSnapshotJson)): Card {
  const done = new Map(bundle.workLogs.map(log => [log.operationKey, closed(log)]));
  return {
    code: bundle.bundleCode, model: snapshot.modelName, color: bundle.color, size: bundle.size, qty: bundle.qtyCurrent,
    tasks: snapshot.operations.map(op => ({
      operationKey: op.operationKey, name: op.name, amount: payment(op.rateRub, bundle.qtyCurrent).toFixed(2),
      done: done.get(op.operationKey),
    })),
  };
}

export async function readCard(db: TenantDb, qrToken: string) {
  const bundle = await db.bundle.findUnique({ where: { qrToken, ...open }, select: cardFields });
  if (!bundle) throw new AccessError("Пачка закрыта или не найдена. Проверьте маршрутный лист.", 404);
  return card(bundle);
}

export async function offlineCards(db: TenantDb, after?: string) {
  const size = 80;
  const rows = await db.bundle.findMany({
    where: { ...open, id: after ? { gt: after } : undefined }, orderBy: { id: "asc" }, take: size, select: cardFields,
  });
  const sheets = new Map<string, z.output<typeof workSheet>>();
  // Справочник не выдаёт действующие QR. Для поиска устройство хеширует считанный токен.
  return {
    next: rows.length === size ? rows.at(-1)?.id : undefined,
    cards: rows.map(row => {
      const sheet = sheets.get(row.orderId) ?? workSheet.parse(row.order.techSnapshotJson);
      sheets.set(row.orderId, sheet);
      return { hash: createHash("sha256").update(row.qrToken).digest("hex"), card: card(row, sheet) };
    }),
  };
}

function sum(rows: { totalRub: Prisma.Decimal }[]) {
  return rows.reduce((total, row) => total.plus(row.totalRub), new Decimal("0")).toFixed(2);
}

async function replay(tx: Transaction, userId: string, input: Scan) {
  const old = await tx.workLog.findMany({
    where: { scanId: input.clientEventId },
    select: { userId: true, operationKey: true, totalRub: true, bundle: { select: { qrToken: true } } },
  });
  if (!old.length) return null;
  if (old.length !== input.operationKeys.length || old.some(log =>
    log.userId !== userId || log.bundle.qrToken !== input.qrToken || !input.operationKeys.includes(log.operationKey))) {
    throw new AccessError("Этот номер скана уже использован для другой работы.", 409);
  }
  return { replayed: true, totalRub: sum(old) };
}

export async function recordWork(db: TenantDb, actor: { tenantId: string; userId: string }, input: Scan) {
  const { tenantId, userId } = actor;
  const { qrToken, operationKeys, clientEventId } = input;
  try {
    return await db.$transaction(async tx => {
      const previous = await replay(tx, userId, input);
      if (previous) return previous;
      const bundle = await tx.bundle.findUnique({
        where: { qrToken }, select: {
          id: true, orderId: true, qtyCurrent: true, order: { select: { techSnapshotJson: true, clientId: true } },
        },
      });
      if (!bundle) throw new AccessError("Пачка не найдена.", 404);
      const { operations } = workSheet.parse(bundle.order.techSnapshotJson);
      const scannedAt = new Date();
      await assertOpen(tx, moscowDate(scannedAt));
      const rows = operationKeys.map((operationKey, index) => {
        const op = operations.find(row => row.operationKey === operationKey);
        if (!op) throw new AccessError("Операции нет в техкарте заказа.");
        const totalRub = payment(op.rateRub, bundle.qtyCurrent);
        if (totalRub.gte("10000000000")) throw new AccessError("Сумма за операцию превышает допустимую.");
        return {
          tenantId, bundleId: bundle.id, userId, operationKey, operationName: op.name,
          qtyUnits: bundle.qtyCurrent, rateRub: new Decimal(op.rateRub), totalRub, scannedAt,
          // Уникальный идентификатор первой строки защищает всё подтверждение от параллельного повтора.
          clientEventId: index === 0 ? clientEventId : randomUUID(), scanId: clientEventId,
        };
      });
      const locked = await tx.bundle.updateMany({
        where: { ...open, id: bundle.id, AND: { qtyCurrent: bundle.qtyCurrent } }, data: { status: "IN_PROGRESS" },
      });
      if (!locked.count) throw new AccessError("Пачка закрыта или разделена. Возьмите актуальный маршрутный лист.", 409);
      await tx.workLog.createMany({ data: rows });
      await tx.order.updateMany({ where: { id: bundle.orderId, status: { in: ["DRAFT", "IN_CUTTING"] } },
        data: { status: "IN_SEWING" } });
      await milestones(tx, tenantId, bundle.order.clientId, bundle.orderId, "sewing");
      return { replayed: false, totalRub: sum(rows) };
    });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "P2002")) throw error;
    // После нарушения уникальности PostgreSQL откатывает транзакцию. Читаем победивший скан заново.
    const previous = await replay(db, userId, input);
    if (previous) return previous;
    const conflicts = await db.workLog.findMany({
      where: { bundle: { qrToken }, operationKey: { in: operationKeys } },
      select: { ...closedFields, operationName: true },
    });
    const details = conflicts.map(log => {
      const { by, time } = closed(log);
      return "«" + log.operationName + "» уже выполнено — " + by + " в " + time + ".";
    });
    throw new AccessError(details.length ? details.join(" ") + " Скан не начислен." : "Номер скана уже использован.", 409);
  }
}
