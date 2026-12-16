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
