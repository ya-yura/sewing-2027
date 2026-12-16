import Link from "next/link";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { workspace } from "@/lib/auth/session";
import { ClientSelect } from "@/components/data-table";
import { ReceiptForm } from "./receipt";
import { RollList } from "./tables";

type Filters = { clientId?: string; material?: string; color?: string; receipt?: string; page?: string };
const pageSize = 50;

export default async function Warehouse({ searchParams }: { searchParams: Promise<Filters> }) {
  const { db, rights } = await workspace("warehouse");
  const params = await searchParams;
  const clientId = z.uuid().safeParse(params.clientId).data;
  const receipt = z.uuid().safeParse(params.receipt).data;
  const material = z.string().trim().max(200).safeParse(params.material).data;
  const color = z.string().trim().max(50).safeParse(params.color).data;
  const page = z.coerce.number().int().min(1).max(1000000).safeParse(params.page).data ?? 1;
  const where: Prisma.FabricRollWhereInput = {
    clientId, m15ReceiptId: receipt, materialName: { contains: material, mode: "insensitive" },
    color: { contains: color, mode: "insensitive" },
  };
  const pageLink = (n: number) => ({
    pathname: "/dashboard/warehouse", query: { clientId, material, color, receipt, page: n },
  });
  const [clients, rolls, groups] = await Promise.all([
    db.client.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.fabricRoll.findMany({
      where, skip: (page - 1) * pageSize, take: pageSize + 1,
      orderBy: [{ m15Receipt: { docDate: "desc" } }, { id: "asc" }],
      select: {
        id: true, materialName: true, color: true, lotNumber: true, qtyRemaining: true, unit: true, status: true,
        qtyDoc: true, qtyFact: true, client: { select: { name: true } }, m15Receipt: { select: { docNumber: true } },
      },
    }),
    db.fabricRoll.groupBy({
      by: ["unit"], where: { ...where, qtyRemaining: { gt: new Prisma.Decimal("0") } },
      _sum: { qtyRemaining: true }, _count: true,
    }),
  ]);
  const totals = { M: new Prisma.Decimal("0"), KG: new Prisma.Decimal("0") };
  let active = 0;
  for (const group of groups) {
    totals[group.unit] = group._sum.qtyRemaining ?? new Prisma.Decimal("0");
    active += group._count;
  }
  return <div className="stack">
    <header><p className="eyebrow">Давальческое сырьё</p><h1>Склад тканей</h1></header>
    {clients.length ? <details key={receipt ?? "all"} className="sheet editor" open={!rolls.length && !material && !color && !clientId && !receipt}>
      <summary>Принять рулоны по М-15</summary>
      <ReceiptForm clients={clients} />
    </details> : rights.catalog ? <Link className="action" href="/dashboard/clients">Сначала добавьте заказчика</Link>
      : <p>Попросите владельца или технолога добавить заказчика.</p>}
    <section className="sheet stack">
      {receipt && <div className="bar">
        <h2>Накладная М-15 № {rolls[0]?.m15Receipt.docNumber ?? "—"}</h2>
        {!!rolls.length && <a className="secondary" target="_blank" rel="noopener" href={"/api/warehouse/labels?m15ReceiptId=" + receipt}>Ярлыки накладной в PDF</a>}
        <Link className="text-link" href="/dashboard/warehouse">Все накладные</Link>
      </div>}
      <form key={JSON.stringify([clientId, material, color])} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto_auto]" action="/dashboard/warehouse">
        {receipt && <input type="hidden" name="receipt" value={receipt} />}
        <ClientSelect clients={clients} filter initial={clientId} />
        <label>Материал<input name="material" defaultValue={material} maxLength={200} placeholder="Все материалы" /></label>
        <label>Цвет<input name="color" defaultValue={color} maxLength={50} placeholder="Все цвета" /></label>
        <button className="action">Показать</button><Link className="secondary" href="/dashboard/warehouse">Сбросить</Link>
      </form>
      <div className="bar border-y py-5">
        <div><small>Рулонов с остатком</small><strong className="metric">{active}</strong></div>
        <div><small>Остаток в метрах</small><strong className="metric">{totals.M.toFixed(3)} м</strong></div>
        <div><small>Остаток по весу</small><strong className="metric">{totals.KG.toFixed(3)} кг</strong></div>
      </div>
      <RollList rows={rolls.slice(0, pageSize).map(row => ({
        id: row.id, material: row.materialName, color: row.color, lot: row.lotNumber,
        client: row.client.name, doc: row.m15Receipt.docNumber, unit: row.unit, status: row.status,
        remaining: row.qtyRemaining.toFixed(3), delta: row.qtyFact.minus(row.qtyDoc).toFixed(3),
      }))} />
      {(page > 1 || rolls.length > pageSize) && <div className="bar">
        {page > 1 && <Link className="text-link" href={pageLink(page - 1)}>← Назад</Link>}
        <small>Страница {page}</small>
        {rolls.length > pageSize && <Link className="text-link" href={pageLink(page + 1)}>Далее →</Link>}
      </div>}
    </section>
  </div>;
}
