import { checkAccess, AccessError } from "@/lib/auth/http";
import { digest } from "@/lib/auth/credentials";

export function checkOperator(request: Request, { tenantId, userId }: { tenantId: string; userId: string }) {
  // Непрозрачный ключ очереди остаётся прежним при повторном входе той же швеи.
  const scope = digest("terminal:" + tenantId + ":" + userId);
  const expected = request.headers.get("x-operator");
  if (expected !== null && expected !== scope) throw new AccessError("На устройстве сменился сотрудник.", 403);
  return scope;
}

export async function operator(request: Request) {
  const context = await checkAccess("ownWork");
  return { ...context, scope: checkOperator(request, context.session) };
}

export function privateJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}
