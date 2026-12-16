import { checkOwner, endpoint } from "@/lib/auth/http";
import { employeeAccess, setEmailAccess } from "@/lib/employees";

export const POST = endpoint(async request => {
  const { session } = await checkOwner();
  await setEmailAccess(session.tenantId, employeeAccess.parse(await request.json()));
});
