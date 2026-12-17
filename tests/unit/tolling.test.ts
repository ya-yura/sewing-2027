import { expect, it } from "vitest";
import { balance } from "@/lib/reports/tollingReport";
import type { FabricMovementType } from "@/generated/prisma/enums";

const item = { material: "Футер", color: "Индиго", unit: "M" } as const;
const move = (movementType: FabricMovementType, qty: string, orderId: string | null = null, date = "2026-02-01") =>
  ({ ...item, movementType, qty, orderId, date });
const ledger = [
  move("RECEIPT", "100.010", null, "2026-01-02"), move("CUT", "20.025", "a", "2026-01-18"),
  move("RECEIPT", "0.100"), move("RECEIPT", "0.200"), move("CUT", "10.015", "b"),
  move("RETURN_REST", "0.700", "b"), move("WASTE_NORM", "0.333", "b"),
  move("WASTE_OVER", "0.111", "b"), move("DEFECT", "0.345", "b"), move("RETURN_CLIENT", "1.111"),
  move("RETURN_CLIENT", "2.000", null, "2026-03-01"),
];
const norms = [{ ...item, pieces: 7, qty: "1.305" }];

it("период учитывает начальный остаток, раздельные отходы, лоскут и возврат без ошибок округления", () => {
  const [row] = balance(ledger, norms, { start: "2026-02-01", end: "2026-02-28" });
  expect(row!.opening.toFixed(3)).toBe("79.985");
  expect(row!.RECEIPT.toFixed(3)).toBe("0.300");
  expect(row!.norm.toFixed(3)).toBe("9.135");
  expect(row!.WASTE_NORM.toFixed(3)).toBe("0.333");
  expect(row!.WASTE_OVER.toFixed(3)).toBe("0.111");
  expect(row!.DEFECT.toFixed(3)).toBe("0.345");
  expect(row!.closing.toFixed(3)).toBe("69.070");
});

it("заказ отделяет расход с общих рулонов от расхода выбранного заказа", () => {
  const [row] = balance(ledger, norms, { orderId: "a" });
  expect(row!.CUT.toFixed(3)).toBe("20.025");
  expect(row!.other.toFixed(3)).toBe("10.104");
  expect(row!.closing.toFixed(3)).toBe("67.070");
});

it("не складывает килограммы с метрами или разные цвета и не списывает норматив", () => {
  const receipt = move("RECEIPT", "999999999.999");
  const rows = balance([receipt, { ...receipt, unit: "KG" }, { ...receipt, color: "Белый" },
    move("CUT", "0.001", "a")], norms, { orderId: "a" });
  expect(rows.map(row => row.closing.toFixed(3))).toEqual(["999999999.998", "999999999.999", "999999999.999"]);
});
