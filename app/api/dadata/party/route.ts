import { z } from "zod";
import { inn } from "@/lib/auth/accounts";
import { AccessError, clientIp, endpoint, limit } from "@/lib/auth/http";

export const GET = endpoint(async request => {
  const query = inn.parse(new URL(request.url).searchParams.get("inn"));
  const key = process.env.DADATA_API_KEY;
  if (!key || key.includes("placeholder")) throw new AccessError("Введите реквизиты вручную.", 503);
  await limit("dadata:" + clientIp(request), { attempts: 30, window: 60, block: 60 });
  const response = await fetch("https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(4500),
    headers: { Authorization: "Token " + key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, type: "LEGAL", branch_type: "MAIN", count: 1 }),
  });
  if (!response.ok) throw new AccessError("Подсказки недоступны.", 503);
  const { suggestions } = z.object({ suggestions: z.array(z.object({
    value: z.string(), data: z.object({ inn: z.literal(query), kpp: z.string().nullish(),
      address: z.object({ value: z.string() }).nullish() }),
  })) }).parse(await response.json());
  const party = suggestions[0];
  if (!party) throw new AccessError("Организация не найдена.", 404);
  return Response.json({ name: party.value, kpp: party.data.kpp ?? "", legalAddress: party.data.address?.value ?? "" });
});
