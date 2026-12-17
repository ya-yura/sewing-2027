import { Queue } from "bullmq";
import { digest } from "@/lib/auth/credentials";
import { authRedis } from "@/lib/redis";

export const queueName = "label-pdf-queue";
export const lifetime = 900;
export type LabelData = {
  tenantId: string; bundleId: string; ids: string[]; gtin14: string;
  model: string; size: string; color: string; mpBarcode: string;
  date: string; composition: string; height: "40" | "60";
};
export const fileKey = (tenantId: string, id: string) => "labels:" + tenantId + ":" + id;
export const signature = (tenantId: string, id: string) => digest(fileKey(tenantId, id));

let queue: Queue<LabelData> | undefined;
export function labelQueue() {
  return queue ??= new Queue<LabelData>(queueName, { connection: authRedis(),
    defaultJobOptions: { attempts: 2, backoff: { type: "fixed", delay: 1000 },
      removeOnComplete: { age: lifetime, count: 1000 }, removeOnFail: { age: lifetime, count: 100 } } });
}
