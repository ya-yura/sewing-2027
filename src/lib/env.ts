import { z } from "zod";

const required = z.string().trim().min(1);
const url = (protocol: RegExp) => z.url({ protocol, hostname: /.+/ });
const httpUrl = url(/^https?$/);

export const envSchema = z.object({
  DATABASE_URL: url(/^postgres(ql)?$/).refine((value) => (URL.parse(value)?.pathname.length ?? 0) > 1),
  REDIS_URL: url(/^rediss?$/).refine((value) => /^(?:\/\d*)?$/.test(URL.parse(value)?.pathname ?? "")),
  AUTH_SECRET: required.min(32),
  S3_ENDPOINT: httpUrl,
  S3_BUCKET: required.min(3).max(63).regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/),
  S3_ACCESS_KEY: required,
  S3_SECRET_KEY: required,
  DADATA_API_KEY: required,
  TELEGRAM_BOT_TOKEN: required.regex(/^\d+:[A-Za-z0-9_-]{30,}$/),
  TOCHKA_API_TOKEN: required,
  APP_URL: httpUrl,
});

export type Env = z.infer<typeof envSchema>;

export function getEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const keys = new Set(result.error.issues.map((issue) => issue.path.join(".")));
    throw new Error(`Проверьте переменные окружения: ${[...keys].join(", ")}`);
  }
  return result.data;
}
