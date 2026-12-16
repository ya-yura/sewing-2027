import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { authRedis } from "@/lib/redis";
import { reserveAttempt } from "@/lib/auth/limiter";

const redis = authRedis();
const scope = "pin:test:" + randomUUID();
const key = "access:attempts:" + scope;

afterAll(async () => {
  await redis.del(key);
  redis.disconnect();
});

it("атомарно пропускает пять попыток за пять минут, блокирует на 15 минут и не продлевает блок", async () => {
  const first = await reserveAttempt(redis, scope);
  expect(await redis.ttl(key)).toBeGreaterThanOrEqual(299);
  await first.success();
  expect(await redis.exists(key)).toBe(0);
  await redis.zadd(key, Date.now() - 301000, "устаревшая");
  const attempts = await Promise.all(Array.from({ length: 10 }, () => reserveAttempt(redis, scope)));
  expect(attempts.filter(a => a.retryAfter === 0)).toHaveLength(5);
  expect(attempts.filter(a => a.retryAfter >= 899)).toHaveLength(5);
  const remaining = await redis.pttl(key);
  expect(remaining).toBeGreaterThan(898000);
  expect(remaining).toBeLessThanOrEqual(900000);
  expect((await reserveAttempt(redis, scope)).retryAfter).toBeGreaterThan(0);
  expect(await redis.pttl(key)).toBeLessThanOrEqual(remaining);
  await redis.pexpire(key, 1);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect((await reserveAttempt(redis, scope)).retryAfter).toBe(0);
});
