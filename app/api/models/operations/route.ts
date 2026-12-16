import { checkAccess, endpoint } from "@/lib/auth/http";
import { operationData, operationFields } from "@/lib/models";
import { byId } from "@/lib/production-input";

export const GET = endpoint(async request => {
  const { db } = await checkAccess("catalog");
  const where = byId.parse(Object.fromEntries(new URL(request.url).searchParams));
  const { operations } = await db.model.findUniqueOrThrow({
    where, select: { operations: { select: operationFields, orderBy: { seqOrder: "asc" } } },
  });
  return Response.json(operations.map(row => ({ ...operationData(row), id: undefined })));
});
