import { z } from "zod";
import { AccessError, checkAccess, endpoint, privateJson } from "@/lib/auth/http";
import { parseFile } from "@/lib/kiz/parser";
import { insertCodes } from "@/lib/kiz/pool";

const limit = 10 * 1024 * 1024;

export const POST = endpoint(async request => {
  const { db, session } = await checkAccess("manageKiz");
  if (Number(request.headers.get("content-length")) > limit + 65536) throw new AccessError("Файл больше 10 МБ.", 413);
  const form = await request.formData();
  const orderId = z.uuid().parse(form.get("orderId"));
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || !/\.(csv|tsv|txt|pdf)$/i.test(file.name)) {
    throw new AccessError("Выберите непустой файл CSV, TSV, TXT или PDF.");
  }
  if (file.size > limit) throw new AccessError("Файл больше 10 МБ.", 413);
  const { validCodes, errors, duplicatesInFile } = await parseFile(new Uint8Array(await file.arrayBuffer()), file.name);
  const inserted = await db.$transaction(tx => insertCodes(tx, session.tenantId, orderId, validCodes), { timeout: 60000 });
  return privateJson({ inserted, duplicatesInPool: validCodes.length - inserted, errors, duplicatesInFile });
}, "multipart/form-data");
