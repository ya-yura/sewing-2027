import { z } from "zod";
import { checkOwner, endpoint } from "@/lib/auth/http";
import { employeeInput, saveEmployee } from "@/lib/employees";
import { staff } from "@/lib/auth/rbac";

export const POST = endpoint(async request => {
  const { session } = await checkOwner();
  await saveEmployee(session.tenantId, employeeInput.parse(await request.json()));
});

export const DELETE = endpoint(async request => {
  const { db } = await checkOwner();
  const { id } = z.object({ id: z.uuid() }).strict().parse(await request.json());
  await db.user.delete({ where: { id, ...staff } });
});
