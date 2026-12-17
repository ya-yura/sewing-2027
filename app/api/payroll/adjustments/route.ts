import { checkAccess, endpoint } from "@/lib/auth/http";
import { byId } from "@/lib/production-input";
import { adjustmentInput } from "@/lib/payroll/calc";
import { addAdjustment, removeAdjustment } from "@/lib/payroll/period";

export const POST = endpoint(async request => {
  const { db, session } = await checkAccess("payroll");
  const input = adjustmentInput.parse(await request.json());
  await db.$transaction(tx => addAdjustment(tx, session, input));
});

export const DELETE = endpoint(async request => {
  const { db, session } = await checkAccess("payroll");
  const { id } = byId.parse(await request.json());
  await db.$transaction(tx => removeAdjustment(tx, session, id));
});
