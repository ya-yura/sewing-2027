import { randomUUID } from "node:crypto";
import { checkAccess, endpoint, privateJson } from "@/lib/auth/http";
import { pack, requestSchema } from "@/lib/kiz/packing";
import { labelQueue, signature } from "@/lib/kiz/jobs";

export const POST = endpoint(async request => {
  const { db, session: { tenantId } } = await checkAccess("kiz");
  const input = requestSchema.parse(await request.json());
  const { card, ids } = await db.$transaction(tx => pack(tx, tenantId, input), { timeout: 30000 });
  if (input.action !== "reserve" && input.action !== "reprint") return privateJson({ card });
  const jobId = randomUUID();
  const { model, size, color, gtin14, mpBarcode } = card;
  const { date, composition, height } = input;
  try {
    await labelQueue().add("labels", { tenantId, bundleId: card.id, ids, model, size, color, gtin14,
      mpBarcode, date, composition, height }, { jobId });
  } catch {
    // Резерв уже зафиксирован. Повтор печати использует те же коды.
    return privateJson({ card, warning: "Очередь недоступна. Коды сохранены, повторите печать." });
  }
  return privateJson({ card, ticket: "/api/packing/labels?id=" + jobId + "&sig=" + signature(tenantId, jobId) });
});
