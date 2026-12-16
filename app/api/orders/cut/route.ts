import { Prisma } from "@/generated/prisma/client";
import { AccessError, checkAccess, endpoint } from "@/lib/auth/http";
import { cutInput } from "@/lib/order-input";
import { recordCut } from "@/lib/orders";
import { discardPhoto, uploadPhoto } from "@/lib/s3";

export const POST = endpoint(async request => {
  const { db, session } = await checkAccess("cutOrders");
  if (Number(request.headers.get("content-length")) > 32 * 1024 * 1024) {
    throw new AccessError("Уменьшите суммарный размер файлов до 30 МБ.", 413);
  }
  const form = await request.formData();
  const input = cutInput.parse(JSON.parse(String(form.get("cut"))));
  const photos = new Map<string, string>();
  try {
    for (const row of input.rolls) {
      const file = form.get(row.fabricRollId);
      if (!(file instanceof File) || !file.size) continue;
      if (new Prisma.Decimal(row.DEFECT).isZero()) throw new AccessError("Для фотографии укажите количество брака.");
      photos.set(row.fabricRollId, await uploadPhoto(session.tenantId, file));
    }
    const result = await db.$transaction(tx => recordCut(tx, session, input, photos),
      { isolationLevel: "Serializable", timeout: 15000 });
    return Response.json(result);
  } catch (error) {
    await Promise.all([...photos.values()].map(ref => discardPhoto(session.tenantId, ref)));
    throw error;
  }
}, "multipart/form-data");
