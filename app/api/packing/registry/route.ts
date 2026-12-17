import { z } from "zod";
import { checkAccess, endpoint } from "@/lib/auth/http";
import { registry } from "@/lib/kiz/registry";

export const GET = endpoint(async request => {
  const { db } = await checkAccess("kiz");
  const orderId = z.uuid().parse(new URL(request.url).searchParams.get("orderId"));
  return new Response(new Uint8Array(await registry(db, orderId)), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": 'attachment; filename="ki-' + orderId + '.xlsx"',
    "Cache-Control": "private, no-store",
  } });
});
