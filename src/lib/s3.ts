import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { AccessError } from "./auth/http";
import { envSchema } from "./env";

const root = join(process.cwd(), ".uploads");
const localStorageEnabled = () => process.env.PHOTO_STORAGE === "local";
let client: S3Client | undefined;
function storage() {
  if (client) return client;
  const env = envSchema.pick({ S3_ENDPOINT: true, S3_ACCESS_KEY: true, S3_SECRET_KEY: true, S3_BUCKET: true }).parse(process.env);
  client = new S3Client({
    endpoint: env.S3_ENDPOINT, region: process.env.S3_REGION || "us-east-1", forcePathStyle: true, maxAttempts: 2,
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    requestHandler: { connectionTimeout: 2500, requestTimeout: 15000 },
  });
  return client;
}

function objectKey(tenantId: string, ref: string) {
  const [scheme, key] = ref.split(":");
  if (!key || !key.startsWith(tenantId + "/") || !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/.test(key)
    || !(scheme === "s3" || (scheme === "local" && (localStorageEnabled() || process.env.NODE_ENV === "development")))) {
    throw new AccessError("Фото недоступно.", 404);
  }
  return { local: scheme === "local", Key: key, Bucket: process.env.S3_BUCKET };
}

async function preparePhoto(file: File) {
  if (file.size > 5 * 1024 * 1024) throw new AccessError("Фото должно быть до 5 МБ.", 413);
  const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25000000 });
  try {
    const { format } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(format)) throw new Error();
    return await image.rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
  } catch {
    throw new AccessError("Нужен файл JPEG, PNG или WebP до 25 мегапикселей.");
  }
}

export async function uploadPhoto(tenantId: string, file: File) {
  const body = await preparePhoto(file);
  const Key = tenantId + "/" + randomUUID() + ".webp";
  if (!localStorageEnabled()) {
    try {
      await storage().send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key, Body: body, ContentType: "image/webp" }));
      return "s3:" + Key;
    } catch {
      if (process.env.NODE_ENV !== "development") throw new AccessError("Не удалось сохранить фото в хранилище.", 503);
    }
  }
  await mkdir(join(root, tenantId), { recursive: true });
  await writeFile(join(root, Key), body, { flag: "wx" });
  return "local:" + Key;
}

export async function readPhoto(tenantId: string, ref: string) {
  const { local, ...params } = objectKey(tenantId, ref);
  if (local) return readFile(join(root, params.Key));
  const result = await storage().send(new GetObjectCommand(params));
  if (!result.Body) throw new AccessError("Фото не найдено.", 404);
  return result.Body.transformToByteArray();
}

export async function photoResponse(tenantId: string, ref: string | null) {
  if (!ref) throw new AccessError("Фото не найдено.", 404);
  return new Response(new Uint8Array(await readPhoto(tenantId, ref)), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function discardPhoto(tenantId: string, ref: string) {
  try {
    const { local, ...params } = objectKey(tenantId, ref);
    if (local) await unlink(join(root, params.Key));
    else await storage().send(new DeleteObjectCommand(params));
  } catch {
    console.error("Не удалось очистить неиспользуемое фото.");
  }
}
