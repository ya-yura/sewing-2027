import { byTerminal, terminalInput } from "@/lib/auth/accounts";
import { AccessError, clientIp, endpoint, limit } from "@/lib/auth/http";
import { startSession } from "@/lib/auth/session";

export const POST = endpoint(async request => {
  const input = terminalInput.parse(await request.json());
  const attempt = await limit(input.pin ? "pin:" + input.code : "badge:" + clientIp(request));
  const user = await byTerminal(input);
  if (!user) throw new AccessError("Проверьте код цеха и ПИН или бейдж.", 401);
  await attempt.success();
  await startSession(user, input.isTerminalMode);
});
