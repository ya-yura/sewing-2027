import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { workspace } from "@/lib/auth/session";
import { canCut, compareBundleCodes, matrixSchema, movementNames, orderStatuses, snapshotSchema } from "@/lib/order-input";
import { units } from "@/lib/production-input";
import { MatrixTable } from "../matrix";
import { Bundles, PrintLinks } from "./bundles";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { db, rights } = await workspace("orders");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const order = await db.order.findUnique({
    where: { id }, select: {
      orderNumber: true, deadlineAt: true, status: true, client: { select: { id: true, name: true } },
      contractPriceUnit: rights.contractPriceUnit, matrixJson: true, techSnapshotJson: true,
      cutBatches: { orderBy: { cutDate: "desc" }, select: {
        id: true, cutDate: true, totalUnitsCut: true, matrixFactJson: true, cutter: { select: { fullName: true } },
        fabricMovements: { select: {
          id: true, movementType: true, qty: true, photoUrl: true,
          fabricRoll: { select: { id: true, materialName: true, unit: true } },
        } },
      } },
      bundles: { select: {
        id: true, bundleCode: true, status: true, color: true, size: true, qtyCurrent: true, qtyInitial: true,
        parentBundle: { select: { bundleCode: true } }, children: { select: { qtyInitial: true } },
        _count: { select: { workLogs: true } },
      } },
    },
  });
  if (!order) notFound();
  const snapshot = snapshotSchema.safeParse(order.techSnapshotJson).data;
  const plan = matrixSchema.safeParse(order.matrixJson).data;
  const batches = order.cutBatches.map(batch => ({ ...batch, matrix: matrixSchema.parse(batch.matrixFactJson) }));
  const bundles = order.bundles.sort(compareBundleCodes);
  const active = bundles.reduce((sum, bundle) => sum + bundle.qtyCurrent, 0);
  return <div className="stack">
    <Link href="/dashboard/orders" className="text-link self-start">← Заказы</Link>
    <header className="bar">
      <div><p className="eyebrow">{order.client.name} · {orderStatuses[order.status]}</p><h1>Заказ № {order.orderNumber}</h1></div>
      {rights.manageKiz && <Link className="secondary" href={"/dashboard/orders/" + id + "/kiz"}>Маркировка КИЗ</Link>}
      {rights.kiz && <a className="secondary" href={"/api/packing/registry?orderId=" + id}>Выгрузить реестр КИ</a>}
      {snapshot && plan && rights.cutOrders && canCut(order.status) &&
        <Link className="action" href={"/dashboard/orders/" + id + "/cut"}>Акт раскроя</Link>}
    </header>
    {rights.catalog && <div className="tools"><b>Отчёт по сырью</b>
      {["pdf", "xlsx"].map(type => <a key={type} className="secondary"
        href={`/api/reports/tolling?clientId=${order.client.id}&orderId=${id}&type=${type}`}>{type.toUpperCase()}</a>)}
    </div>}
    {!snapshot || !plan ? <p className="problem">В заказе нет сохранённой техкарты или плана. Раскрой недоступен.</p> : <>
      <section className="sheet stack">
        <div className="bar"><h2>{snapshot.modelName} · {snapshot.skuInternal}</h2>
          <b>Срок до {order.deadlineAt.toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" })}</b></div>
        {rights.contractPriceUnit && <p>Договорная цена {order.contractPriceUnit.toFixed(2)} ₽ за шт.</p>}
        <h3 className="font-bold">Выкроено по цветам и размерам</h3>
        <MatrixTable grid={{ sizes: snapshot.sizes, colors: snapshot.colors }} plan={plan}
          rows={batches.flatMap(batch => batch.matrix)} />
        <details className="editor"><summary>Техкарта и нормы на дату создания заказа</summary>
          <ol className="stack">{snapshot.operations.map(op => <li key={op.operationKey}>
            {op.seqOrder}. {op.name} {op.equipment && " · " + op.equipment}
            {op.normSeconds && " · " + op.normSeconds + " с"}{!op.isRequired && " · Необязательно"}
            {rights.rates && " · " + op.rateRub + " ₽"}
          </li>)}</ol>
          {!snapshot.operations.length && <p>Операции не заданы.</p>}
          <h3 className="mt-4 font-bold">Расход на изделие</h3>
          {!snapshot.norms.length && <p>Нормы не заданы.</p>}
          {snapshot.norms.map((row, i) => <p key={i}>{row.size} · {row.material} · {row.qty} {units[row.unit]}</p>)}
        </details>
      </section>
      <section className="sheet stack">
        <div className="bar"><h2>Пачки · {active} шт.</h2>
          {!!active && <PrintLinks orderId={id} />}</div>
        <Bundles orderId={id} canSplit={rights.splitBundles} rows={bundles.map(row => ({
          id: row.id, code: row.bundleCode, color: row.color, size: row.size, status: row.status,
          current: row.qtyCurrent, initial: row.qtyInitial, parent: row.parentBundle?.bundleCode, done: row._count.workLogs,
          defects: row.status === "WRITTEN_OFF" ? row.qtyInitial - row.children.reduce((sum, c) => sum + c.qtyInitial, 0) : 0,
        }))} />
      </section>
      {!!batches.length && <section className="sheet stack"><h2>Акты раскроя</h2>
        {batches.map(batch => <details className="editor person" key={batch.id}>
          <summary>{batch.cutDate.toLocaleDateString("ru-RU", { timeZone: "UTC" })} · {batch.cutter.fullName} · {batch.totalUnitsCut} шт.</summary>
          <div className="stack">
            <MatrixTable grid={{ sizes: snapshot.sizes, colors: snapshot.colors }} rows={batch.matrix} />
            {batch.fabricMovements.map(m => <div key={m.id} className="bar">
              <span>{m.fabricRoll.materialName} · № {m.fabricRoll.id.slice(0, 8)}</span>
              <b>{m.movementType === "RECEIPT" || m.movementType === "RETURN_CLIENT" ? "Движение" : movementNames[m.movementType]} · {m.qty.toFixed(3)} {units[m.fabricRoll.unit]}</b>
              {rights.warehouse && m.photoUrl && <a className="text-link" target="_blank" rel="noopener" href={"/api/orders/defect?id=" + m.id}>Фото брака</a>}
            </div>)}
            <PrintLinks orderId={id} batchId={batch.id} />
          </div>
        </details>)}
      </section>}
    </>}
  </div>;
}
