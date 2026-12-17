import { workspace } from "@/lib/auth/session";
import { Clients } from "./clients";
import { moscowDate } from "@/lib/payroll/calc";

export default async function ClientsPage() {
  const { db, rights } = await workspace("catalog");
  const rows = await db.client.findMany({
    orderBy: { name: "asc" }, select: { id: true, name: true, inn: true, contactName: true, contactPhone: true, portalToken: rights.portal },
  });
  const username = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "") ?? "";
  const bot = process.env.TELEGRAM_WEBHOOK_SECRET && /^[a-z0-9_]{2,29}bot$/i.test(username) ? username : "";
  return <Clients rows={rows} app={process.env.APP_URL!} bot={bot} today={moscowDate(new Date())} />;
}
