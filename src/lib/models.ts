import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AccessError } from "./auth/http";
import type { Transaction } from "./db";
import { type modelInput, readNorms } from "./production-input";

export const operationFields = {
  id: true, name: true, equipment: true, rateRub: true, normSeconds: true, isRequired: true, stage: true,
} as const;

export function operationData(row: Prisma.TechOperationGetPayload<{ select: typeof operationFields }>) {
  return { ...row, rateRub: row.rateRub.toFixed(2), equipment: row.equipment ?? "", normSeconds: row.normSeconds?.toString() ?? "" };
}

export async function loadModel(db: Transaction, id: string) {
  const row = await db.model.findUniqueOrThrow({
    where: { id }, select: {
      id: true, name: true, clientId: true, skuInternal: true, sizesJson: true, colorsJson: true,
      photoUrl: true, consumptionNormsJson: true,
      operations: { orderBy: { seqOrder: "asc" }, select: operationFields },
    },
  });
  const sizes = z.array(z.string()).parse(row.sizesJson);
  const version = createHash("sha256").update(JSON.stringify(row)).digest("hex");
  return {
    photoUrl: row.photoUrl,
    data: {
      id, version, clientId: row.clientId, name: row.name, skuInternal: row.skuInternal,
      sizes, colors: z.array(z.string()).parse(row.colorsJson), hasPhoto: !!row.photoUrl, removePhoto: false,
      norms: readNorms(row.consumptionNormsJson, sizes), operations: row.operations.map(operationData),
    },
  };
}

export async function saveModel(tx: Transaction, tenantId: string, input: z.output<typeof modelInput>, photo?: string) {
  const { id, clientId, name, skuInternal, colors, sizes, operations, norms } = input;
  const previous = id ? await loadModel(tx, id) : null;
  if (previous?.data.version !== input.version) throw new AccessError("Модель изменилась. Обновите страницу.", 409);
  const owned = new Set(previous?.data.operations.map(row => row.id));
  for (const row of operations) {
    if (row.id && !owned.delete(row.id)) throw new AccessError("Проверьте операции техкарты.");
  }
  const data = {
    clientId, name, skuInternal, sizesJson: sizes, colorsJson: colors, consumptionNormsJson: norms,
    photoUrl: photo ?? (input.removePhoto ? null : previous?.photoUrl ?? null),
  };
  const model = id
    ? await tx.model.update({ where: { id }, data, select: { id: true } })
    : await tx.model.create({ data: { tenantId, ...data }, select: { id: true } });
  // Сохраняем идентификаторы операций, не конфликтуя с уникальными позициями при перестановке.
  const changed = !isDeepStrictEqual(previous?.data.operations ?? [], operations);
  if (changed && previous) await tx.techOperation.deleteMany({ where: { modelId: model.id } });
  if (changed && operations.length) await tx.techOperation.createMany({
    data: operations.map((row, i) => ({
      ...row, tenantId, modelId: model.id, seqOrder: i + 1, equipment: row.equipment || null,
      rateRub: new Prisma.Decimal(row.rateRub), normSeconds: row.normSeconds ? Number(row.normSeconds) : null,
    })),
  });
  return { id: model.id, obsolete: previous?.photoUrl !== data.photoUrl ? previous?.photoUrl : null };
}
