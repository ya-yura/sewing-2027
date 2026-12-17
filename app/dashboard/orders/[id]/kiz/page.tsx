import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { workspace } from "@/lib/auth/session";
import { pool } from "@/lib/kiz/pool";
import { PoolEditor } from "./pool-editor";

export default async function Marking({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await workspace("manageKiz");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await db.$transaction(tx => pool(tx, id), { isolationLevel: "RepeatableRead" });
  if (!data) notFound();
  return <div className="stack">
    <Link href={"/dashboard/orders/" + id} className="text-link self-start">← Заказ № {data.number}</Link>
    <header><p className="eyebrow">Честный ЗНАК</p><h1>Маркировка КИЗ</h1></header>
    <PoolEditor orderId={id} data={data} />
  </div>;
}
