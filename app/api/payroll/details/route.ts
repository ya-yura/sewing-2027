import { AccessError, checkAccess, endpoint, privateJson } from "@/lib/auth/http";
import { filter } from "@/lib/payroll/calc";
import { breakdown } from "@/lib/payroll/report";

export const GET = endpoint(async request => {
  const { db } = await checkAccess("payroll");
  const query = filter.parse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.userId) throw new AccessError("Выберите сотрудника.");
  const details = await db.$transaction(tx => breakdown(tx, query), { isolationLevel: "RepeatableRead" });
  return privateJson(details.get(query.userId) ?? { logs: [], changes: [] });
});
