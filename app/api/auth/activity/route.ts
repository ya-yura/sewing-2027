import { AccessError, endpoint } from "@/lib/auth/http";
import { touchSession } from "@/lib/auth/session";

export const POST = endpoint(async () => {
  if (!await touchSession()) throw new AccessError("Сеанс завершён.", 401);
});
