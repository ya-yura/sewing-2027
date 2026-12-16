import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { Prisma } from "@/generated/prisma/client";
import { permissions } from "@/lib/auth/rbac";
import { rollSheet } from "@/lib/badges";
import { clientInput, discrepancy, modelInput, movementInput, readNorms, rollInput } from "@/lib/production-input";
import { remainingAfter } from "@/lib/warehouse";

const decimal = (value: string) => new Prisma.Decimal(value);
const fabricRollId = randomUUID();

it("считает остаток до тысячных и различает списание и возврат", () => {
  const part = remainingAfter(decimal("100.000"), decimal("99.999"), "CUT");
  expect(part.qtyRemaining.toFixed(3)).toBe("0.001");
  expect(part.status).toBe("PARTIAL");
  expect(remainingAfter(part.qtyRemaining, decimal("0.001"), "CUT").status).toBe("DEPLETED");
  expect(remainingAfter(part.qtyRemaining, decimal("0.001"), "RETURN_CLIENT").status).toBe("RETURNED");
  expect(discrepancy("100", "99,999")).toBe("-0.001");
  expect(discrepancy("1.234", "1.235")).toBe("+0.001");
});

it.each(["-1", "0", "0.0001", "1.001", "NaN", "Infinity"])("отклоняет недопустимое списание %s", qty => {
  expect(() => remainingAfter(decimal("1"), decimal(qty), "CUT")).toThrow();
});

it("не принимает чужие ключи, подмену типа, дроби сверх точности и числа JSON", () => {
  const input = { fabricRollId, movementType: "RETURN_CLIENT", qty: "1,23" };
  expect(movementInput.parse(input).qty).toBe("1.230");
  for (const patch of [{ tenantId: randomUUID() }, { orderId: randomUUID() }, { movementType: "CUT" },
    { movementType: "RECEIPT" }, { qty: 1 }, { qty: "0" }, { qty: "1.0001" }, { qty: "1e2" }]) {
    expect(movementInput.safeParse({ ...input, ...patch }).success).toBe(false);
  }
  expect(rollInput.safeParse({ materialName: "Лён", color: "Синий", lotNumber: "", unit: "KG",
    qtyDoc: "1", qtyFact: "0", widthCm: "10" }).success).toBe(false);
});

it("допускает только ИНН организаций и ограничивает рабочие разделы по ролям", () => {
  const client = { name: "Бренд", inn: "123456789012", contactName: "", contactPhone: "" };
  expect(clientInput.safeParse(client).success).toBe(false);
  expect(clientInput.safeParse({ ...client, inn: "1234567890" }).success).toBe(true);
  for (const role of ["OWNER", "TECHNOLOGIST"] as const) expect(permissions(role)).toMatchObject({ catalog: true, warehouse: true });
  expect(permissions("CUTTER")).toMatchObject({ catalog: false, warehouse: true });
  for (const role of ["SEAMSTRESS", "PACKER_QC"] as const) expect(permissions(role)).toMatchObject({ catalog: false, warehouse: false });
});

it("читает общую демо-норму по размерам и разрешает штуки только для фурнитуры", () => {
  const norms = readNorms({ material: "Лён", unit: "M", qty: "1.25" }, ["S", "M"]);
  expect(norms.map(row => [row.size, row.qty])).toEqual([["S", "1.250"], ["M", "1.250"]]);
  const model = { name: "Топ", skuInternal: "A", clientId: randomUUID(), colors: ["Синий"],
    sizes: ["S", "M"], norms, removePhoto: false, operations: [] };
  expect(modelInput.safeParse(model).success).toBe(true);
  expect(modelInput.safeParse({ ...model, sizes: ["S"] }).success).toBe(false);
  expect(modelInput.safeParse({ ...model, norms: [{ ...norms[0], unit: "PCS" }] }).success).toBe(false);
  expect(modelInput.safeParse({ ...model, norms: [{ ...norms[0], kind: "TRIM", unit: "PCS" }] }).success).toBe(true);
});

it("размещает восемь ярлыков на листе А4 и переносит девятый", async () => {
  const bytes = await rollSheet(Array.from({ length: 9 }, () => ({
    id: randomUUID(), materialName: "Кулирная гладь", color: "Молочный", lotNumber: "П-1", client: "Бренд",
    quantity: "10.000 кг", width: "180 см", document: "М-15 № 1",
  })));
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
});
