import { endpoint } from "@/lib/auth/http";
import { touchSession } from "@/lib/auth/session";
import { operator, privateJson } from "@/lib/terminal/operator";
import { recordWork, scanInput } from "@/lib/terminal/work";

export const POST = endpoint(async request => {
  const { db, session } = await operator(request);
  const input = scanInput.parse(await request.json());
  const result = await recordWork(db, session, input);
  if (session.isTerminalMode) await touchSession(session);
  return privateJson(result);
});
