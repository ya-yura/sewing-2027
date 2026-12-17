import { UnrecoverableError, Worker } from "bullmq";
import { Api } from "grammy";
import { envSchema } from "../lib/env";
import { queueName, type LabelData } from "../lib/kiz/jobs";
import { generateLabelsPdf } from "./jobs/generateLabelsPdf";
import { createWorkerRedis } from "../lib/redis";
import { startNotifications } from "./jobs/telegram";

const connection = createWorkerRedis(envSchema.shape.REDIS_URL.parse(process.env.REDIS_URL));
const stopNotifications = process.env.TELEGRAM_WEBHOOK_SECRET
  ? startNotifications(connection, new Api(envSchema.shape.TELEGRAM_BOT_TOKEN.parse(process.env.TELEGRAM_BOT_TOKEN))) : undefined;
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
    await Promise.all([worker.close(), labels.close(), stopNotifications?.()]);
  } finally {
    connection.disconnect();
  }
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
