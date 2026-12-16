import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { workspace } from "@/lib/auth/session";
import { loadModel } from "@/lib/models";
import { ModelEditor } from "../editor";

export default async function ModelPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await workspace("catalog");
  const { id } = await params;
  if (id !== "new" && !z.uuid().safeParse(id).success) notFound();
  const [clients, sources, current] = await Promise.all([
    db.client.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.model.findMany({
      where: { id: id === "new" ? undefined : { not: id }, operations: { some: {} } },
      select: { id: true, name: true, skuInternal: true }, orderBy: { name: "asc" },
    }),
    id === "new" ? null : loadModel(db, id).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "P2025") notFound();
      throw error;
    }),
  ]);
  return <div className="stack">
    <Link className="text-link self-start" href="/dashboard/models">← Модели и техкарты</Link>
    <h1>{current?.data.name ?? "Новая модель"}</h1>
    {!clients.length ? <Link className="action" href="/dashboard/clients">Сначала добавьте заказчика</Link>
      : <ModelEditor key={id} clients={clients} sources={sources} initial={current?.data} />}
  </div>;
}
