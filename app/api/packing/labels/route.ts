import { timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { z } from "zod";
import { AccessError, checkAccess, endpoint, privateJson } from "@/lib/auth/http";
import { fileKey, labelQueue, lifetime, signature } from "@/lib/kiz/jobs";
import { thermalPages } from "@/lib/kiz/thermal";
import { authRedis } from "@/lib/redis";

export const GET = endpoint(async request => {
  const { session: { tenantId }, db } = await checkAccess("kiz");
  const params = new URL(request.url).searchParams;
  const id = z.uuid().parse(params.get("id"));
  const sig = z.string().regex(/^[\w-]{43}$/).parse(params.get("sig"));
  if (!timingSafeEqual(Buffer.from(signature(tenantId, id)), Buffer.from(sig))) throw new AccessError("Нет доступа к файлу.", 403);
  const job = await labelQueue().getJob(id);
  if (!job || job.data.tenantId !== tenantId || Date.now() - job.timestamp > lifetime * 1000) {
    throw new AccessError("Срок ссылки истёк. Повторите печать.", 410);
  }
  const state = await job.getState();
  if (state === "failed") throw new AccessError("Этикетки не сформированы. Обновите пачку и повторите печать.", 409);
  if (state !== "completed") return privateJson({ ready: false }, 202);
  if (!params.has("format")) return privateJson({ ready: true });
  const format = z.enum(["pdf", "zpl"]).parse(params.get("format"));
  const { ids, bundleId } = job.data;
  if (await db.kizPool.count({ where: { id: { in: ids }, bundleId, status: "PRINTED" } }) !== ids.length) {
    throw new AccessError("Статус кодов изменился. Сформируйте новый файл.", 409);
  }
  const bytes = await authRedis().getBuffer(fileKey(tenantId, id));
  if (!bytes) throw new AccessError("Файл удалён. Повторите печать.", 410);
  const pdf = format === "pdf";
  return new Response(pdf ? new Uint8Array(bytes) : Readable.toWeb(Readable.from(thermalPages(bytes))) as ReadableStream, {
    headers: { "Content-Type": pdf ? "application/pdf" : "application/octet-stream",
      "Content-Disposition": 'attachment; filename="labels-' + id + '.' + format + '"', "Cache-Control": "private, no-store" },
  });
});
