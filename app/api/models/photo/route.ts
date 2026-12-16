import { AccessError, checkAccess, endpoint } from "@/lib/auth/http";
import { byId } from "@/lib/production-input";
import { readPhoto } from "@/lib/s3";

export const GET = endpoint(async request => {
  const { db, session } = await checkAccess("catalog");
  const where = byId.parse(Object.fromEntries(new URL(request.url).searchParams));
  const { photoUrl } = await db.model.findUniqueOrThrow({ where, select: { photoUrl: true } });
  if (!photoUrl) throw new AccessError("Фото не найдено.", 404);
  return new Response(new Uint8Array(await readPhoto(session.tenantId, photoUrl)), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
});
