import { checkAccess, endpoint } from "@/lib/auth/http";
import { byId } from "@/lib/production-input";
import { photoResponse } from "@/lib/s3";

export const GET = endpoint(async request => {
  const { db, session } = await checkAccess("warehouse");
  const { id } = byId.parse(Object.fromEntries(new URL(request.url).searchParams));
  const { photoUrl } = await db.fabricMovement.findUniqueOrThrow({
    where: { id, movementType: "DEFECT" }, select: { photoUrl: true },
  });
  return photoResponse(session.tenantId, photoUrl);
});
