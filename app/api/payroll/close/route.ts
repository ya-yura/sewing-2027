import { checkOwner, endpoint } from "@/lib/auth/http";
import { interval } from "@/lib/payroll/calc";
import { closePeriod } from "@/lib/payroll/period";

export const POST = endpoint(async request => {
  const { db, session } = await checkOwner();
  const range = interval.parse(await request.json());
  await db.$transaction(tx => closePeriod(tx, session, range));
});
