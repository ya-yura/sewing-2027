import { z } from "zod";
import { checkAccess, endpoint } from "@/lib/auth/http";
import { download } from "@/lib/reports/download";

export const GET = endpoint(async request => {
  const { db } = await checkAccess("catalog");
  const params = new URL(request.url).searchParams;
  const clientId = z.uuid().parse(params.get("clientId"));
  params.delete("clientId");
  z.enum(["pdf", "xlsx"]).parse(params.get("type"));
  return download(db, clientId, params);
});
