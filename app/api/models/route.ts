import { AccessError, checkAccess, endpoint } from "@/lib/auth/http";
import { saveModel } from "@/lib/models";
import { byId, modelInput } from "@/lib/production-input";
import { discardPhoto, uploadPhoto } from "@/lib/s3";

export const POST = endpoint(async request => {
  const { session: { tenantId }, db } = await checkAccess("catalog");
  if (Number(request.headers.get("content-length")) > 7 * 1024 * 1024) throw new AccessError("Уменьшите размер файла.", 413);
  const form = await request.formData();
  const input = modelInput.parse(JSON.parse(String(form.get("model"))));
  const file = form.get("photo");
  const photo = file instanceof File && file.size ? await uploadPhoto(tenantId, file) : undefined;
  const saved = await db.$transaction(tx => saveModel(tx, tenantId, input, photo), { isolationLevel: "Serializable" })
    .catch(async (error: unknown) => {
      if (photo) await discardPhoto(tenantId, photo);
      if (error instanceof Error && "code" in error && error.code === "P2002") {
        throw new AccessError("Этот артикул уже используется в цехе.", 409);
      }
      throw error;
    });
  if (saved.obsolete) await discardPhoto(tenantId, saved.obsolete);
  return Response.json({ id: saved.id });
}, "multipart/form-data");

export const DELETE = endpoint(async request => {
  const { session, db } = await checkAccess("catalog");
  const where = byId.parse(await request.json());
  const model = await db.$transaction(async tx => {
    await tx.techOperation.deleteMany({ where: { modelId: where.id } });
    return tx.model.delete({ where, select: { photoUrl: true } });
  });
  if (model.photoUrl) await discardPhoto(session.tenantId, model.photoUrl);
});
