import { endpoint } from "@/lib/auth/http";
import { endSession, current } from "@/lib/auth/session";
import { checkOperator } from "@/lib/terminal/operator";

export const POST = endpoint(async request => {
  if (request.headers.has("x-operator")) {
    const access = await current();
    if (access) checkOperator(request, access.session);
  }
  await endSession();
});
