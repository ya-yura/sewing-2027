import { UnrecoverableError, Worker } from "bullmq";
import { getEnv } from "../lib/env";
import { queueName, type LabelData } from "../lib/kiz/jobs";
import { generateLabelsPdf } from "./jobs/generateLabelsPdf";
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

const labels = new Worker<LabelData>(queueName, job => generateLabelsPdf(job.data, job.id!, connection), { connection });
labels.on("error", () => console.error("Ошибка очереди этикеток."));
labels.on("failed", job => console.error("Не удалось подготовить этикетки", job?.id));

async function shutdown() {
  try {
    await Promise.all([worker.close(), labels.close()]);
  } finally {
    connection.disconnect();
  }
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
