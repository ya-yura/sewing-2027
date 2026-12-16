import Link from "next/link";
import { workspace } from "@/lib/auth/session";
import { tags } from "@/lib/production-input";
import { OrderEditor } from "./order-editor";

export default async function NewOrder() {
  const { db } = await workspace("createOrders");
  const [clients, models] = await Promise.all([
    db.client.findMany({ where: { models: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.model.findMany({ orderBy: { name: "asc" }, select: {
      id: true, clientId: true, name: true, skuInternal: true, sizesJson: true, colorsJson: true,
      _count: { select: { operations: true } },
    } }),
  ]);
  return <div className="stack">
    <Link href="/dashboard/orders" className="text-link self-start">← Заказы</Link>
    <h1>Новый заказ</h1>
    {models.length ? <OrderEditor clients={clients} models={models.map(model => ({
      id: model.id, clientId: model.clientId, name: model.skuInternal + " · " + model.name,
      sizes: tags.parse(model.sizesJson), colors: tags.parse(model.colorsJson), operations: model._count.operations,
    }))} /> : <Link className="action" href="/dashboard/models/new">Сначала добавьте модель</Link>}
  </div>;
}
