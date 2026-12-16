import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { bundleParts } from "@/lib/orders";
import { childQuantities, cutInput, netFabric, orderInput, validMatrix } from "@/lib/order-input";
import { routeSheets } from "@/lib/route-sheets";
import { permissions } from "@/lib/auth/rbac";

const matrix = [{ color: "Синий", size: "S", qty: 42 }, { color: "Белый", size: "M", qty: 20 }];
const grid = { colors: ["Синий", "Белый"], sizes: ["S", "M"] };
const order = { clientId: randomUUID(), modelId: randomUUID(), orderNumber: "24", deadline: "2027-01-15",
  contractPriceUnit: "1000,05", matrix };

it("учитывает доступ к цене при создании, раскрое и делении", () => {
  expect(permissions("OWNER", true)).toMatchObject({ createOrders: true, cutOrders: true, splitBundles: true });
  expect(permissions("TECHNOLOGIST", true)).toMatchObject({ createOrders: false, cutOrders: true, splitBundles: true });
  expect(permissions("TECHNOLOGIST")).toMatchObject({ createOrders: true, cutOrders: true, splitBundles: true });
  expect(permissions("CUTTER")).toMatchObject({ createOrders: false, cutOrders: true, splitBundles: false });
  for (const role of ["PACKER_QC", "SEAMSTRESS"] as const) {
    expect(permissions(role)).toMatchObject({ createOrders: false, cutOrders: false, splitBundles: false });
  }
});

it("принимает цену строкой и не разрешает передавать снимок или цех с клиента", () => {
  expect(orderInput.parse(order).contractPriceUnit).toBe("1000.05");
  for (const patch of [{ techSnapshotJson: [] }, { tenantId: randomUUID() }, { contractPriceUnit: 1 },
    { matrix: [] }, { matrix: [{ ...matrix[0], qty: -1 }] }, { matrix: [{ ...matrix[0], qty: 1.5 }] }]) {
    expect(orderInput.safeParse({ ...order, ...patch }).success).toBe(false);
  }
  expect(validMatrix(matrix, grid)).toBe(true);
  expect(validMatrix([...matrix, ...matrix], grid)).toBe(false);
  expect(validMatrix(matrix, { ...grid, sizes: ["S"] })).toBe(false);
});

it("не смешивает размеры и цвета в неполных пачках", () => {
  const parts = bundleParts(matrix, 20);
  expect(parts.map(row => row.qty)).toEqual([20, 20, 2, 20]);
  expect(parts[2]).toEqual({ color: "Синий", size: "S", qty: 2 });
  expect(parts[3]).toEqual(matrix[1]);
  expect(() => bundleParts(matrix, 0)).toThrow();
});

it("считает списание до тысячной, отклоняет повтор рулона и отрицательные значения", () => {
  const row = { fabricRollId: randomUUID(), CUT: "10.5", RETURN_REST: "1.25", WASTE_NORM: "0.5",
    WASTE_OVER: "0.001", DEFECT: "0.249" };
  expect(netFabric(row).toFixed(3)).toBe("10.000");
  const input = { id: randomUUID(), orderId: randomUUID(), matrix, bundleSize: 20, cutDate: "2026-12-16" };
  for (const rolls of [[row, row], [{ ...row, DEFECT: "-1" }], [{ ...row, CUT: "1.0001" }], []]) {
    expect(cutInput.safeParse({ ...input, rolls }).success).toBe(false);
  }
});

it("сохраняет количество при делении и исключает брак из годного остатка", () => {
  expect(childQuantities(20, 2, "SPLIT")).toEqual([2, 18]);
  expect(childQuantities(20, 2, "DEFECT")).toEqual([18]);
  expect(childQuantities(20, 20, "DEFECT")).toEqual([]);
  expect(childQuantities(20, 20, "SPLIT")).toBeNull();
  expect(childQuantities(20, 21, "DEFECT")).toBeNull();
  expect(childQuantities(20, -1, "SPLIT")).toBeNull();
});

it("печатает четыре карточки на А4 и одну на 75×120 мм, переносит длинный маршрут", async () => {
  const cards = Array.from({ length: 5 }, (_, i) => ({
    bundleCode: "#24-" + (i + 1), qrToken: randomUUID(), color: "Оливковый", size: "44", qtyCurrent: 20,
  }));
  const route = { orderNumber: "24", modelName: "Сарафан", operations: [{ seqOrder: 1, name: "Подшить низ" }] };
  const a4 = await PDFDocument.load(await routeSheets("a4", route, cards));
  expect(a4.getPageCount()).toBe(2);
  const thermal = await PDFDocument.load(await routeSheets("thermal", route, cards));
  expect(thermal.getPageCount()).toBe(5);
  expect(thermal.getPage(0).getWidth()).toBeCloseTo(75 * 72 / 25.4);
  expect(thermal.getPage(0).getHeight()).toBeCloseTo(120 * 72 / 25.4);
  const long = { ...route, operations: Array.from({ length: 50 }, (_, i) => ({ name: "Операция", seqOrder: i + 1 })) };
  expect((await PDFDocument.load(await routeSheets("thermal", long, cards.slice(0, 1)))).getPageCount()).toBeGreaterThan(1);
}, 15000);
