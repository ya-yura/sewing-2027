import { notFound } from "next/navigation";
import { cabinet } from "@/lib/auth/session";
import { sectionKeys, sections } from "@/lib/sections";

async function records(key: keyof typeof sections, { db, rights, session }: Awaited<ReturnType<typeof cabinet>>) {
  const take = 50;
  switch (key) {
    case "orders": {
      const orders = await db.order.findMany({ take, orderBy: { deadlineAt: "asc" },
        select: { orderNumber: true, deadlineAt: true, contractPriceUnit: rights.contractPriceUnit } });
      return orders.map(row => "№ " + row.orderNumber + " · " + row.deadlineAt.toLocaleDateString("ru-RU")
        + (rights.contractPriceUnit ? " · " + row.contractPriceUnit.toFixed(2) + " ₽ за шт." : ""));
    }
    case "rates":
      return (await db.techOperation.findMany({ take, orderBy: { seqOrder: "asc" }, select: { name: true, rateRub: true } }))
        .map(row => row.name + " · " + row.rateRub.toFixed(2) + " ₽");
    case "payroll":
      return (await db.payrollPeriod.findMany({ take, orderBy: { startDate: "desc" }, select: { startDate: true, endDate: true } }))
        .map(row => row.startDate.toLocaleDateString("ru-RU") + " — " + row.endDate.toLocaleDateString("ru-RU"));
    case "finances":
      return (await db.invoiceSaas.findMany({ take, select: { invoiceNumber: true, amountRub: true } }))
        .map(row => "№ " + row.invoiceNumber + " · " + row.amountRub.toFixed(2) + " ₽");
    case "ownWork":
      return (await db.workLog.findMany({ where: { userId: session.userId }, take, orderBy: { scannedAt: "desc" },
        select: { operationName: true, qtyUnits: true, scannedAt: true } }))
        .map(row => row.scannedAt.toLocaleDateString("ru-RU") + " · " + row.operationName + " · " + row.qtyUnits + " шт.");
    case "kiz":
      return ["Свободных кодов — " + await db.kizPool.count({ where: { status: "FREE" } })];
    case "portal":
      return ["Подключено заказчиков — " + await db.client.count({ where: { tgChatId: { not: null } } })];
  }
}

export default async function Section({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const context = await cabinet();
  const key = sectionKeys.find(key => key === section);
  if (!key || !context.rights[key]) notFound();
  const rows = await records(key, context);
  return <div className="stack"><h1>{sections[key]}</h1>
    <section className="sheet stack">{rows.length ? rows.map((row, i) => <p key={i}>{row}</p>) : "Записей пока нет."}</section>
  </div>;
}
