import Decimal from "decimal.js";
import { z } from "zod";

export const byId = z.strictObject({ id: z.uuid() });
const name = z.string().trim().min(1).max(200);
const optional = z.string().trim().max(120).transform(value => value || null);

export const clientInput = z.strictObject({
  id: z.uuid().optional(), name,
  inn: z.string().trim().regex(/^(?:\d{10})?$/).transform(value => value || null),
  contactName: optional,
  contactPhone: z.string().trim().max(32).regex(/^[+\d ()-]*$/)
    .refine(text => !text || /^\d{7,15}$/.test(text.replace(/\D/g, ""))).transform(value => value || null),
});

// В форме и JSON только строки. Не допускаем скрытого округления при записи DECIMAL(12,s).
export function decimal(scale: 2 | 3, allowZero = false) {
  return z.string().trim().regex(scale === 3 ? /^\d{1,9}([.,]\d{1,3})?$/ : /^\d{1,10}([.,]\d{1,2})?$/)
    .transform(value => new Decimal(value.replace(",", ".")))
    .refine(value => allowZero || value.gt("0"))
    .transform(value => value.toFixed(scale, Decimal.ROUND_HALF_UP));
}

export const stages = { SEWING: "Пошив", FINISHING: "Отделка", QC: "ОТК", PACKING: "Упаковка" } as const;
export const units = { M: "м", KG: "кг", PCS: "шт." } as const;
const tag = z.string().trim().min(1).max(50);
export const tags = z.array(tag).min(1).max(100).refine(values => new Set(values.map(v => v.toLowerCase())).size === values.length);
export const operation = z.strictObject({
  id: z.uuid().optional(), name, equipment: z.string().trim().max(120),
  rateRub: decimal(2, true), normSeconds: z.string().regex(/^[1-9]\d{0,7}$|^$/),
  isRequired: z.boolean(), stage: z.enum(["SEWING", "FINISHING", "QC", "PACKING"]),
});
const fabricUnit = z.enum(["M", "KG"]);
const quantity = decimal(3);
export const norm = z.strictObject({
  size: tag, kind: z.enum(["FABRIC", "TRIM"]), material: name, unit: z.enum(["M", "KG", "PCS"]), qty: quantity,
}).refine(row => row.kind !== "FABRIC" || row.unit !== "PCS");

export const modelInput = z.strictObject({
  id: z.uuid().optional(), version: z.string().length(64).optional(),
  clientId: z.uuid(), name, skuInternal: z.string().trim().min(1).max(80),
  sizes: tags, colors: tags, removePhoto: z.boolean(),
  operations: z.array(operation).max(500), norms: z.array(norm).max(2000),
}).refine(model => model.norms.every(row => model.sizes.includes(row.size)));

export type Operation = z.input<typeof operation>;
export type Norm = z.input<typeof norm>;
export type ModelData = z.input<typeof modelInput> & { hasPhoto?: boolean };

export function readNorms(json: unknown, sizes: string[]): Norm[] {
  // У первых демо-моделей общая норма ткани для всех размеров.
  const legacy = z.object({ material: name, unit: fabricUnit, qty: quantity }).safeParse(json);
  if (legacy.success) return sizes.map(size => ({ size, kind: "FABRIC", ...legacy.data }));
  if (typeof json === "object" && json && !Object.keys(json).length) return [];
  return z.array(norm).parse(json);
}

export const rollInput = z.strictObject({
  materialName: name, color: tag, lotNumber: optional, unit: fabricUnit,
  qtyDoc: quantity, qtyFact: quantity, widthCm: decimal(2),
});
export const receiptInput = z.strictObject({
  clientId: z.uuid(), docNumber: z.string().trim().min(1).max(80), docDate: z.iso.date(),
  contractRef: name, rolls: z.array(rollInput).min(1).max(100),
});
const movement = { fabricRollId: z.uuid(), qty: quantity, notes: z.string().trim().max(500).default("") };
export const movementInput = z.discriminatedUnion("movementType", [
  z.strictObject({ ...movement, movementType: z.literal("CUT"), orderId: z.uuid() }),
  z.strictObject({ ...movement, movementType: z.literal("RETURN_CLIENT") }),
]);

export function discrepancy(doc: string, fact: string) {
  const a = quantity.safeParse(doc);
  const b = quantity.safeParse(fact);
  if (!a.success || !b.success) return "—";
  const delta = new Decimal(b.data).minus(a.data);
  return (delta.gt("0") ? "+" : "") + delta.toFixed(3);
}
