import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";

export const pinPolicy = { attempts: 5, window: 300, block: 900 };

// Одна атомарная операция на скользящем окне. Резервируем место до проверки
// секрета, чтобы параллельные запросы не могли пройти сверх лимита.
const reserve = `
local key = KEYS[1]
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local limit, window, block = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local untilMs = redis.call('ZSCORE', key, 'blocked')
if untilMs and tonumber(untilMs) > now then return math.ceil((untilMs - now) / 1000) end
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window * 1000)
redis.call('ZADD', key, now, ARGV[4])
if redis.call('ZCARD', key) >= limit then
  redis.call('ZADD', key, now + block * 1000, 'blocked')
  redis.call('EXPIRE', key, block)
else
  redis.call('EXPIRE', key, window)
end
return 0`;

export async function reserveAttempt(redis: Pick<Redis, "eval">, scope: string, policy = pinPolicy) {
  const key = "access:attempts:" + scope;
  const id = randomUUID();
  const retryAfter = Number(await redis.eval(reserve, 1, key, policy.attempts, policy.window, policy.block, id));
  return {
    retryAfter,
    async success() {
      if (!retryAfter) await redis.eval(`
        if redis.call('ZREM', KEYS[1], ARGV[1]) == 1 then
          redis.call('ZREM', KEYS[1], 'blocked')
        end
      `, 1, key, id);
    },
  };
}
