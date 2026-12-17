import { isIP } from "node:net";
import { z } from "zod";
import { current } from "./session";
import { authRedis } from "../redis";
import { reserveAttempt } from "./limiter";
import type { WorkspaceRight } from "./rbac";

export class AccessError extends Error {
  constructor(message: string, readonly status = 400, readonly retryAfter?: number) {
    super(message);
  }
}

export function privateJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function clientIp(request: Request) {
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  if (!ip || !isIP(ip)) throw new AccessError("Не удалось определить адрес подключения.", 400);
  return ip;
}

export async function limit(scope: string, policy?: Parameters<typeof reserveAttempt>[2]) {
  const attempt = await reserveAttempt(authRedis(), scope, policy);
  if (attempt.retryAfter) throw new AccessError(
    `Слишком много попыток. Повторите через ${Math.ceil(attempt.retryAfter / 60)} мин.`, 429, attempt.retryAfter);
  return attempt;
}

export async function checkOwner() {
  return checkAccess("manageShop");
}

export async function checkAccess(right: WorkspaceRight) {
  const context = await current();
  if (!context?.rights[right]) throw new AccessError("Нет доступа к разделу.", 403);
  return context;
}

export function endpoint(handler: (request: Request) => Promise<Response | void>, format = "application/json") {
  return async (request: Request) => {
    try {
      if (request.method !== "GET") {
        const origin = request.headers.get("origin");
        if (!origin || new URL(origin).origin !== new URL(process.env.APP_URL!).origin ||
          request.headers.get("content-type")?.split(";")[0] !== format) {
          throw new AccessError("Недопустимый источник запроса.", 403);
        }
      }
      return (await handler(request)) ?? Response.json({ ok: true });
    } catch (error) {
      if (error instanceof AccessError) return Response.json({ error: error.message }, {
        status: error.status, headers: error.retryAfter ? { "Retry-After": String(error.retryAfter) } : {},
      });
      if (error instanceof z.ZodError || error instanceof SyntaxError) {
        return Response.json({ error: "Проверьте заполнение полей формы." }, { status: 400 });
      }
      if (error instanceof Error && error.message.includes("Расчётный период закрыт")) {
        return Response.json({ error: "Расчётный период закрыт. Изменения запрещены." }, { status: 409 });
      }
      const code = error instanceof Error && "code" in error ? error.code : "";
      if (code === "P2034") return Response.json({ error: "Данные изменились. Обновите список и повторите." }, { status: 409 });
      if (code === "P2002") return Response.json({ error: "Запись с такими данными уже существует." }, { status: 409 });
      if (code === "P2025") return Response.json({ error: "Запись не найдена." }, { status: 404 });
      if (code === "P2003") return Response.json({ error: "Проверьте связи записи. Данные, которые уже используются, нельзя удалить или перепривязать." }, { status: 409 });
      const path = new URL(request.url).pathname.replace(/^\/portal\/[^/]+/, "/portal/***");
      console.error("Сбой обработки запроса", path, error instanceof Error ? error.name : "Ошибка");
      return Response.json({ error: "Сервис временно недоступен. Повторите позже." }, { status: 503 });
    }
  };
}
