import { Redis } from "ioredis";

export function createWorkerRedis(url: string) {
  const client = new Redis(url, { maxRetriesPerRequest: null });
  client.on("error", () => console.error("Соединение воркера с Redis прервано."));
  return client;
}

export async function pingRedis(url: string) {
  const client = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 1500,
    commandTimeout: 1500,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  // Ошибка подключения отражается в результате проверки.
  client.on("error", () => {});
  try {
    await client.connect();
    return (await client.ping()) === "PONG";
  } finally {
    client.disconnect();
  }
}

let shared: Redis | undefined;

export function authRedis() {
  if (!shared) {
    if (!process.env.REDIS_URL) throw new Error("Не задан адрес Redis.");
    shared = new Redis(process.env.REDIS_URL, {
      connectTimeout: 2000, commandTimeout: 3000, maxRetriesPerRequest: 1,
    });
    shared.on("error", () => console.error("Сбой подключения к Redis."));
  }
  return shared;
}
