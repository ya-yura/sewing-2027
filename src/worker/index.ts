import { UnrecoverableError, Worker } from "bullmq";
import { getEnv } from "../lib/env";
import { createWorkerRedis } from "../lib/redis";

const connection = createWorkerRedis(getEnv().REDIS_URL);
const worker = new Worker<unknown, string, string>(
  "shveypotok",
  async (job) => {
    if (job.name === "ping") return "pong";
    throw new UnrecoverableError("Неизвестный тип задания.");
  },
  { connection },
);

worker.on("ready", () => console.log("Воркер «ШвейПоток» готов к работе."));
worker.on("error", () => console.error("Ошибка обработки очереди."));
worker.on("failed", (job) => console.error("Не удалось выполнить задание", job?.id));

async function shutdown() {
  try {
    await worker.close();
  } finally {
    connection.disconnect();
  }
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
