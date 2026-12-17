import { checkAccess, endpoint } from "@/lib/auth/http";
import { binding, bindGtin } from "@/lib/kiz/pool";

export const POST = endpoint(async request => {
  const { db } = await checkAccess("manageKiz");
  const input = binding.parse(await request.json());
  await db.$transaction(tx => bindGtin(tx, input));
});
