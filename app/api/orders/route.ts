import { checkAccess, endpoint } from "@/lib/auth/http";
import { orderInput } from "@/lib/order-input";
import { createOrder } from "@/lib/orders";

export const POST = endpoint(async request => {
  const { db, session } = await checkAccess("createOrders");
  const input = orderInput.parse(await request.json());
  const order = await db.$transaction(tx => createOrder(tx, session.tenantId, input), { isolationLevel: "Serializable" });
  return Response.json(order);
});
