import { workspace } from "@/lib/auth/session";
import { Clients } from "./clients";

export default async function ClientsPage() {
  const { db } = await workspace("catalog");
  const rows = await db.client.findMany({
    orderBy: { name: "asc" }, select: { id: true, name: true, inn: true, contactName: true, contactPhone: true },
  });
  return <Clients rows={rows} />;
}
