import Decimal from "decimal.js";
import { z } from "zod";
import type { FabricMovementType, FabricUnit } from "@/generated/prisma/enums";
import type { Transaction } from "@/lib/db";
import { matrixSchema, snapshotSchema } from "@/lib/order-input";
import { displayDate, interval, iso, moscowDate } from "@/lib/payroll/calc";
import { units } from "@/lib/production-input";

export const scopeSchema = z.union([z.strictObject({ orderId: z.uuid() }), interval]);
export type Scope = z.output<typeof scopeSchema>;
type Position = { material: string; color: string; unit: FabricUnit };
type Movement = Position & { movementType: FabricMovementType; qty: string; date: string; orderId: string | null };
type Norm = Position & { qty: string; pieces: number };

const columns = ["opening", "RECEIPT", "norm", "CUT", "WASTE_NORM", "WASTE_OVER", "DEFECT",
  "RETURN_REST", "other", "RETURN_CLIENT", "closing"] as const;
type Field = typeof columns[number];
type Row = Position & Record<Field, Decimal>;
const zero = () => new Decimal("0");
const sign = (type: FabricMovementType) => type === "RETURN_REST" || type === "RECEIPT" ? 1 : -1;

export function balance(movements: Movement[], norms: Norm[], scope: Scope) {
  const rows = new Map<string, Row>();
  function position({ material, color, unit }: Position) {
    const key = JSON.stringify([material.trim().toLowerCase(), color.trim().toLowerCase(), unit]);
    let row = rows.get(key);
    if (!row) {
      row = { material, color, unit, opening: zero(), RECEIPT: zero(), norm: zero(), CUT: zero(),
        WASTE_NORM: zero(), WASTE_OVER: zero(), DEFECT: zero(), RETURN_REST: zero(), other: zero(),
        RETURN_CLIENT: zero(), closing: zero() };
      rows.set(key, row);
    }
    return row;
  }
  for (const move of movements) {
    if ("end" in scope && move.date > scope.end) continue;
    const row = position(move), type = move.movementType;
    const qty = new Decimal(move.qty);
    const change = sign(type) === 1 ? qty : qty.negated();
    row.closing = row.closing.plus(change);
    if ("start" in scope && move.date < scope.start) row.opening = row.opening.plus(change);
    else if ("orderId" in scope && move.orderId && move.orderId !== scope.orderId) row.other = row.other.minus(change);
    else row[type] = row[type].plus(qty);
  }
  for (const norm of norms) {
    const row = position(norm);
    row.norm = row.norm.plus(new Decimal(norm.qty).times(String(norm.pieces)));
  }
  return [...rows.values()].filter(row => columns.some(field => !row[field].isZero()));
}

export async function tollingReport(tx: Transaction, clientId: string, scope: Scope) {
  const client = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: {
    name: true, inn: true, contactName: true, contactPhone: true,
    tenant: { select: { name: true, inn: true, kpp: true, legalAddress: true } },
  } });
  const period = "start" in scope ? scope : null;
  const orderId = "orderId" in scope ? scope.orderId : undefined;
  const orders = await tx.order.findMany({ where: { clientId, id: orderId }, select: {
    orderNumber: true, techSnapshotJson: true,
    cutBatches: { where: period ? { cutDate: { gte: new Date(period.start), lte: new Date(period.end) } } : {},
      select: { matrixFactJson: true } },
    bundles: { where: { status: "PACKED", packedAt: period ? {
      gte: new Date(period.start + "T00:00:00+03:00"), lte: new Date(period.end + "T23:59:59.999+03:00"),
    } : undefined }, select: { size: true, color: true, qtyCurrent: true } },
  } });
  if (orderId && !orders.length) return null;
  const rolls = await tx.fabricRoll.findMany({ where: { clientId,
    ...(orderId ? { movements: { some: { orderId } } } : {}) },
    orderBy: [{ materialName: "asc" }, { color: "asc" }],
    select: { materialName: true, color: true, unit: true, qtyFact: true,
      m15Receipt: { select: { docNumber: true, docDate: true, contractRef: true } },
      movements: { where: { movementType: { not: "RECEIPT" } }, select: { movementType: true, qty: true, orderId: true, createdAt: true,
        cutBatch: { select: { cutDate: true } } } },
    },
  });
  const documents = new Set<string>();
  const movements: Movement[] = [];
  for (const roll of rolls) {
    const receipt = roll.m15Receipt;
    const docDate = iso(receipt.docDate);
    const entries: Movement[] = roll.movements.map(m => ({
      material: roll.materialName, color: roll.color, unit: roll.unit, orderId: m.orderId,
      qty: m.qty.toFixed(3), movementType: m.movementType,
      date: m.cutBatch ? iso(m.cutBatch.cutDate) : moscowDate(m.createdAt),
    }));
    entries.push({ material: roll.materialName, color: roll.color, unit: roll.unit, orderId: null,
      qty: roll.qtyFact.toFixed(3), movementType: "RECEIPT", date: docDate });
    if (period && !entries.some(m => m.date >= period.start && m.date <= period.end) &&
      !balance(entries, [], period).length) continue;
    const contract = receipt.contractRef?.replace(/^договор\s+/i, "") || "не указан";
    documents.add("М-15 № " + receipt.docNumber + " от " + displayDate(docDate) + " · договор " + contract);
    movements.push(...entries);
  }
  const norms: Norm[] = [];
  const products = new Map<string, { model: string; size: string; color: string; qty: number }>();
  for (const order of orders) {
    if (!order.bundles.length && !order.cutBatches.length) continue;
    const snapshot = snapshotSchema.pick({ modelName: true, norms: true }).parse(order.techSnapshotJson);
    for (const cut of order.cutBatches) {
      for (const item of matrixSchema.parse(cut.matrixFactJson)) {
        for (const norm of snapshot.norms) {
          if (norm.kind === "FABRIC" && norm.unit !== "PCS" && item.size === norm.size) {
            norms.push({ material: norm.material, unit: norm.unit, color: item.color, qty: norm.qty, pieces: item.qty });
          }
        }
      }
    }
    for (const { size, color, qtyCurrent } of order.bundles) {
      const model = snapshot.modelName;
      const key = JSON.stringify([model, size, color]);
      const row = products.get(key) ?? { model, size, color, qty: 0 };
      row.qty += qtyCurrent;
      products.set(key, row);
    }
  }
  const shop = client.tenant;
  const caption = period ? "Период с " + displayDate(period.start) + " по " + displayDate(period.end)
    : "Заказ № " + orders[0]!.orderNumber;
  const header = [
    caption + " · Сформирован " + displayDate(moscowDate(new Date())),
    ["Исполнитель", shop.name, "ИНН " + shop.inn, shop.kpp && "КПП " + shop.kpp, shop.legalAddress].filter(Boolean).join(" · "),
    ["Заказчик", client.name, client.inn && "ИНН " + client.inn, client.contactName, client.contactPhone].filter(Boolean).join(" · "),
    ...(documents.size ? documents : ["Приходных накладных по выборке нет."]),
  ];
  const rows = balance(movements, norms, scope);
  return { header, rows: rows.map(row => [row.material, row.color, units[row.unit],
    ...columns.map(field => row[field].toFixed(3, Decimal.ROUND_HALF_UP))]),
    products: [...products.values()].map(item => [item.model, item.size, item.color, String(item.qty)]) };
}

export type Report = NonNullable<Awaited<ReturnType<typeof tollingReport>>>;
export { reportPdf, reportXlsx } from "./render";
