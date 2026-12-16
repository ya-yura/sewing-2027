import Link from "next/link";
import { workspace } from "@/lib/auth/session";
import { ModelList } from "./list";

export default async function ModelsPage() {
  const { db } = await workspace("catalog");
  const models = await db.model.findMany({
    orderBy: { name: "asc" }, select: { id: true, name: true, skuInternal: true, sizesJson: true, colorsJson: true,
      client: { select: { name: true } }, _count: { select: { operations: true } } },
  });
  return <div className="stack">
    <header className="bar"><h1>Модели и техкарты</h1>
      <Link href="/dashboard/models/new" className="action">Добавить модель</Link></header>
    <section className="sheet"><ModelList rows={models.map(row => ({
      id: row.id, name: row.name, sku: row.skuInternal, client: row.client.name,
      sizes: Array.isArray(row.sizesJson) ? row.sizesJson.join(", ") : "",
      colors: Array.isArray(row.colorsJson) ? row.colorsJson.join(", ") : "", count: row._count.operations,
    }))} /></section>
  </div>;
}
