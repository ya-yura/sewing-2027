import { z } from "zod";
import { AccessError, endpoint, privateJson } from "@/lib/auth/http";
import { authorized, identify } from "@/lib/portal/access";
import { insertCodes } from "@/lib/kiz/pool";
import { parseFile } from "@/lib/kiz/parser";

export const POST = endpoint(async request => {
  const key = { portalToken: new URL(request.url).pathname.split("/")[2] ?? "" };
  const ref = await identify(key);
  if (!ref || !await authorized(ref.db, key)) throw new AccessError("Ссылка недействительна.", 404);
  const limit = 10 * 1024 * 1024;
  if (Number(request.headers.get("content-length")) > limit + 65536) throw new AccessError("Файл больше 10 МБ.", 413);
  const body = await request.formData();
  const orderId = z.uuid().parse(body.get("orderId"));
  const file = body.get("file");
  if (!(file instanceof File) || !file.size || file.size > limit || !/\.csv$/i.test(file.name)) {
    throw new AccessError("Выберите непустой CSV до 10 МБ.");
  }
  const report = await parseFile(new Uint8Array(await file.arrayBuffer()), file.name);
  const inserted = await ref.db.$transaction(async tx => {
    const client = await authorized(tx, key);
    if (!client) throw new AccessError("Ссылка недействительна.", 404);
    await tx.order.findUniqueOrThrow({ where: { id: orderId, clientId: client.id }, select: { id: true } });
    return insertCodes(tx, ref.tenantId, orderId, report.validCodes);
  }, { timeout: 60000 });
  return privateJson({ inserted, errors: report.errors.slice(0, 30), errorCount: report.errors.length,
    duplicates: report.duplicatesInFile.length + report.validCodes.length - inserted });
}, "multipart/form-data");
