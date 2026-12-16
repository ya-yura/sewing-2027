import { endpoint } from "@/lib/auth/http";
import { endSession } from "@/lib/auth/session";

export const POST = endpoint(endSession);
