import { checkAccess, endpoint } from "@/lib/auth/http";
import { splitInput } from "@/lib/order-input";
import { splitBundle } from "@/lib/orders";

export const POST = endpoint(async request => {
  const { db, session } = await checkAccess("splitBundles");
  const input = splitInput.parse(await request.json());
  await db.$transaction(tx => splitBundle(tx, session, input), { isolationLevel: "ReadCommitted" });
});
