import { z } from "zod";
import { byPassword, email } from "@/lib/auth/accounts";
import { AccessError, clientIp, endpoint, limit } from "@/lib/auth/http";
import { startSession } from "@/lib/auth/session";
import { digest } from "@/lib/auth/credentials";
import { truncates } from "bcryptjs";

export const POST = endpoint(async request => {
  const data = z.object({ email, password: z.string().min(1).refine(value => !truncates(value)) }).strict().parse(await request.json());
  const attempt = await limit("login:" + digest(data.email + ":" + clientIp(request)));
  const user = await byPassword(data.email, data.password);
  if (!user) throw new AccessError("Неверная почта или пароль.", 401);
  await attempt.success();
  await startSession(user);
});
