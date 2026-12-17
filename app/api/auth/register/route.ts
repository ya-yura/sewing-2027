import { registerShop, registration } from "@/lib/auth/accounts";
import { AccessError, clientIp, endpoint, limit } from "@/lib/auth/http";
import { startSession } from "@/lib/auth/session";

export const POST = endpoint(async request => {
  if (process.env.REGISTRATION_CLOSED === "1") throw new AccessError("Регистрация цехов закрыта.", 403);
  const input = registration.parse(await request.json());
  const ip = clientIp(request);
  await limit("register:" + ip, { attempts: 10, window: 300, block: 300 });
  await startSession(await registerShop(input, ip));
});
