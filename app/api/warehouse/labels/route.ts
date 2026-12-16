import { z } from "zod";
import { AccessError, checkAccess, endpoint } from "@/lib/auth/http";
import { rollSheet } from "@/lib/badges";
import { byId, units } from "@/lib/production-input";

const filter = z.union([byId, z.strictObject({ m15ReceiptId: z.uuid() })]);

export const GET = endpoint(async request => {
  const { db } = await checkAccess("warehouse");
  const where = filter.parse(Object.fromEntries(new URL(request.url).searchParams));
  const rolls = await db.fabricRoll.findMany({
    where, orderBy: { id: "asc" }, select: {
      id: true, materialName: true, color: true, lotNumber: true, unit: true, qtyFact: true, widthCm: true,
      client: { select: { name: true } }, m15Receipt: { select: { docNumber: true, docDate: true } },
    },
  });
  if (!rolls.length) throw new AccessError("Рулоны не найдены.", 404);
  const bytes = await rollSheet(rolls.map(row => ({
    ...row, quantity: row.qtyFact.toFixed(3) + " " + units[row.unit],
    width: row.widthCm ? row.widthCm.toFixed(2) + " см" : "—", client: row.client.name,
    document: "М-15 № " + row.m15Receipt.docNumber + " от " + row.m15Receipt.docDate.toLocaleDateString("ru-RU", { timeZone: "UTC" }),
  })));
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="rolls.pdf"', "Cache-Control": "private, no-store",
  } });
});
