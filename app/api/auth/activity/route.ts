import { AccessError, endpoint } from "@/lib/auth/http";
import { touchSession } from "@/lib/auth/session";
import { operator } from "@/lib/terminal/operator";

export const POST = endpoint(async request => {
  const access = request.headers.has("x-operator") ? await operator(request) : undefined;
  if (!await touchSession(access?.session)) throw new AccessError("Сеанс завершён.", 401);
});
