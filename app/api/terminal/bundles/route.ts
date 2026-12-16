import { z } from "zod";
import { endpoint } from "@/lib/auth/http";
import { operator, privateJson } from "@/lib/terminal/operator";
import { offlineCards, readCard, token } from "@/lib/terminal/work";

export const POST = endpoint(async request => {
  const { db } = await operator(request);
  const { qrToken } = z.strictObject({ qrToken: token }).parse(await request.json());
  return privateJson(await readCard(db, qrToken));
});

export const GET = endpoint(async request => {
  const { db } = await operator(request);
  const { after } = z.strictObject({ after: z.uuid().optional() }).parse(Object.fromEntries(new URL(request.url).searchParams));
  return privateJson(await offlineCards(db, after));
});
