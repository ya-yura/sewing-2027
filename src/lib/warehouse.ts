import { randomUUID } from "node:crypto";
import { milestones } from "./telegram/events";
import type { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AccessError } from "./auth/http";
import type { Transaction } from "./db";
import type { movementInput, receiptInput } from "./production-input";

export type Actor = { tenantId: string; userId: string };
const Decimal = Prisma.Decimal;

export async function receive(tx: Transaction, actor: Actor, input: z.output<typeof receiptInput>) {
  const { tenantId, userId: createdById } = actor;
  const { rolls, docDate, ...header } = input;
  const receipt = await tx.m15Receipt.create({
    data: { ...header, tenantId, docDate: new Date(docDate) }, select: { id: true },
  });
  const rows = rolls.map(roll => {
    const qtyFact = new Decimal(roll.qtyFact);
    return {
      ...roll, id: randomUUID(), tenantId, clientId: input.clientId, m15ReceiptId: receipt.id,
      qtyFact, qtyRemaining: qtyFact, qtyDoc: new Decimal(roll.qtyDoc), widthCm: new Decimal(roll.widthCm),
    };
  });
  await tx.fabricRoll.createMany({ data: rows });
  await tx.fabricMovement.createMany({ data: rows.map(row => ({
    tenantId, createdById, fabricRollId: row.id, movementType: "RECEIPT", qty: row.qtyFact,
    notes: "М-15 № " + header.docNumber + " · Расхождение " + row.qtyFact.minus(row.qtyDoc).toFixed(3),
  })) });
  await milestones(tx, tenantId, input.clientId, receipt.id, "receipt");
  return receipt;
}

export function remainingAfter(remaining: Prisma.Decimal, qty: Prisma.Decimal, type: "CUT" | "RETURN_CLIENT") {
  if (!qty.isFinite() || !qty.gt("0") || qty.decimalPlaces() > 3) throw new AccessError("Проверьте количество.");
  const qtyRemaining = remaining.minus(qty);
  if (qtyRemaining.lt("0")) throw new AccessError("На рулоне недостаточно ткани.", 409);
  const status = qtyRemaining.isZero() ? (type === "CUT" ? "DEPLETED" : "RETURNED") : "PARTIAL";
  return { qtyRemaining, status } as const;
}

export async function issue(tx: Transaction, actor: Actor, input: z.output<typeof movementInput>) {
  const { fabricRollId: id, movementType, notes } = input;
  const roll = await tx.fabricRoll.findUniqueOrThrow({
    where: { id }, select: { clientId: true, qtyRemaining: true },
  });
  if (movementType === "CUT") {
    const order = await tx.order.findUnique({
      where: { id: input.orderId, clientId: roll.clientId }, select: { id: true },
    });
    if (!order) throw new AccessError("Выберите заказ того же давальца, что и рулон.", 409);
  }
  const qty = new Decimal(input.qty);
  const data = await debitRoll(tx, { id, ...roll }, qty, movementType);
  await tx.fabricMovement.create({ data: {
    tenantId: actor.tenantId, createdById: actor.userId, fabricRollId: id, movementType, qty,
    orderId: movementType === "CUT" ? input.orderId : null, notes: notes || null,
  } });
  return data;
}

export async function debitRoll(tx: Transaction, roll: { id: string; clientId: string; qtyRemaining: Prisma.Decimal },
  qty: Prisma.Decimal, type: "CUT" | "RETURN_CLIENT") {
  const data = remainingAfter(roll.qtyRemaining, qty, type);
  // При конкурентном списании PostgreSQL повторно проверит исходный остаток под блокировкой.
  const { id, clientId, qtyRemaining } = roll;
  const changed = await tx.fabricRoll.updateMany({ where: { id, clientId, qtyRemaining }, data });
  if (!changed.count) throw new AccessError("Остаток изменился. Обновите страницу и повторите.", 409);
  return data;
}
