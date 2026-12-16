import { checkAccess, endpoint } from "@/lib/auth/http";
import { receiptInput } from "@/lib/production-input";
import { receive } from "@/lib/warehouse";

export const POST = endpoint(async request => {
  const { session, db } = await checkAccess("warehouse");
  const input = receiptInput.parse(await request.json());
  return Response.json(await db.$transaction(tx => receive(tx, session, input)));
});
