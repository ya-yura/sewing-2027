import Link from "next/link";
import { workspace } from "@/lib/auth/session";
import { matrixSchema, orderStatuses, totalUnits } from "@/lib/order-input";
import { OrderList } from "./order-list";

export default async function OrdersPage() {
  const { db, rights } = await workspace("orders");
  const orders = await db.order.findMany({
    orderBy: { deadlineAt: "asc" }, select: {
      id: true, orderNumber: true, status: true, deadlineAt: true, matrixJson: true,
      client: { select: { name: true } }, contractPriceUnit: rights.contractPriceUnit,
      cutBatches: { select: { totalUnitsCut: true } },
    },
  });
  return <div className="stack">
    <header className="bar"><h1>Заказы</h1>
      {rights.createOrders && <Link className="action" href="/dashboard/orders/new">Создать заказ</Link>}
    </header>
    <section className="sheet"><OrderList rows={orders.map(row => ({
      id: row.id, number: row.orderNumber, client: row.client.name, status: orderStatuses[row.status],
      deadline: row.deadlineAt.toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" }),
      plan: totalUnits(matrixSchema.safeParse(row.matrixJson).data ?? []),
      cut: row.cutBatches.reduce((sum, item) => sum + item.totalUnitsCut, 0),
      ...(rights.contractPriceUnit ? { price: row.contractPriceUnit.toFixed(2) } : {}),
    }))} /></section>
  </div>;
}
