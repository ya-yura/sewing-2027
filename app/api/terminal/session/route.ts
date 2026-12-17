import { endpoint, privateJson } from "@/lib/auth/http";
import { sessionSeconds } from "@/lib/auth/session";
import { operator } from "@/lib/terminal/operator";

export const GET = endpoint(async request => {
  const { session, scope, shop } = await operator(request);
  return privateJson({
    scope, shared: session.isTerminalMode, code: shop.terminalCode,
    expiresAt: Date.now() + 1000 * await sessionSeconds(),
  });
});
