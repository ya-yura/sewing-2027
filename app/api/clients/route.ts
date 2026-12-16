import { checkAccess, endpoint } from "@/lib/auth/http";
import { byId, clientInput } from "@/lib/production-input";

export const POST = endpoint(async request => {
  const { session, db } = await checkAccess("catalog");
  const { id, ...data } = clientInput.parse(await request.json());
  if (id) await db.client.update({ where: { id }, data });
  else await db.client.create({ data: { ...data, tenantId: session.tenantId } });
});

export const DELETE = endpoint(async request => {
  const { db } = await checkAccess("catalog");
  await db.client.delete({ where: byId.parse(await request.json()) });
});
