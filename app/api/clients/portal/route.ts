import { AccessError, checkOwner, endpoint, privateJson } from "@/lib/auth/http";
import { byId } from "@/lib/production-input";
import { rotate } from "@/lib/portal/access";

export const POST = endpoint(async request => {
  const { db, rights } = await checkOwner();
  if (!rights.portal) throw new AccessError("Портал недоступен на текущем тарифе.", 403);
  const { id } = byId.parse(await request.json());
  return privateJson(await rotate(db, id));
});
