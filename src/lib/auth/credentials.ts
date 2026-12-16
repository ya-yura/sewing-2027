import { createHmac } from "node:crypto";
import { hash } from "bcryptjs";
import { envSchema } from "../env";

export function digest(value: string) {
  return createHmac("sha256", envSchema.shape.AUTH_SECRET.parse(process.env.AUTH_SECRET))
    .update(value).digest("base64url");
}

// Индекс для одного кандидата на проверку bcrypt. В разных цехах значения различаются.
export function pinLookup(tenantId: string, pin: string) {
  return digest(`pin:${tenantId}:${pin}`);
}

export function pinSecret(lookup: string) {
  return digest("verify:" + lookup);
}

export async function pinCredentials(tenantId: string, pin: string) {
  const lookup = pinLookup(tenantId, pin);
  return { pinLookup: lookup, pinHash: await hash(pinSecret(lookup), 12) };
}
