import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { workspace } from "@/lib/auth/session";
import { canCut, matrixSchema, snapshotSchema } from "@/lib/order-input";
import { CutEditor } from "./cut-editor";

export default async function CutPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await workspace("cutOrders");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const order = await db.order.findUnique({
    where: { id }, select: {
      clientId: true, client: { select: { name: true } }, orderNumber: true, techSnapshotJson: true,
      matrixJson: true, status: true, cutBatches: { select: { totalUnitsCut: true } },
    },
  });
  if (!order || !canCut(order.status)) notFound();
  const snapshot = snapshotSchema.safeParse(order.techSnapshotJson).data;
  const plan = matrixSchema.safeParse(order.matrixJson).data;
  if (!snapshot || !plan) notFound();
  const rolls = await db.fabricRoll.findMany({
    where: { clientId: order.clientId, qtyRemaining: { gt: new Prisma.Decimal("0") } },
    select: { id: true, materialName: true, color: true, lotNumber: true, unit: true, qtyRemaining: true },
    orderBy: [{ materialName: "asc" }, { color: "asc" }],
  });
  return <div className="stack">
    <Link href={"/dashboard/orders/" + id} className="text-link self-start">← Заказ № {order.orderNumber}</Link>
    <header><p className="eyebrow">{order.client.name} · {snapshot.modelName}</p><h1>Акт раскроя</h1></header>
    {!rolls.length ? <Link className="action" href="/dashboard/warehouse">Принять ткань этого заказчика на склад</Link>
      : <CutEditor orderId={id} grid={{ sizes: snapshot.sizes, colors: snapshot.colors }}
        date={new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" })}
        previousUnits={order.cutBatches.reduce((sum, batch) => sum + batch.totalUnitsCut, 0)} plan={plan}
        rolls={rolls.map(row => ({ ...row, qtyRemaining: row.qtyRemaining.toFixed(3) }))} />}
  </div>;
}
