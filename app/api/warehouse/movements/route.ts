import { checkAccess, endpoint } from "@/lib/auth/http";
import { movementInput } from "@/lib/production-input";
import { issue } from "@/lib/warehouse";

export const POST = endpoint(async request => {
  const { session, db } = await checkAccess("warehouse");
  const input = movementInput.parse(await request.json());
  await db.$transaction(tx => issue(tx, session, input), { isolationLevel: "Serializable" });
});
