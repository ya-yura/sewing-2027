import { endpoint } from "@/lib/auth/http";
import { operator, privateJson } from "@/lib/terminal/operator";
import { earnings } from "@/lib/terminal/earnings";

export const GET = endpoint(async request => {
  const { db, session } = await operator(request);
  return privateJson(await earnings(db, session.userId));
});
