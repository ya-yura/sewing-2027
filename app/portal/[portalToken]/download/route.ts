import { AccessError, endpoint } from "@/lib/auth/http";
import { authorized, identify } from "@/lib/portal/access";
import { download } from "@/lib/reports/download";

export const GET = endpoint(async request => {
  const url = new URL(request.url);
  const key = { portalToken: url.pathname.split("/")[2] ?? "" };
  const ref = await identify(key);
  const client = ref && await authorized(ref.db, key);
  if (!ref || !client) throw new AccessError("Ссылка недействительна.", 404);
  return download(ref.db, client.id, url.searchParams);
});
