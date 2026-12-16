import type { Card, Operator, Pending, Scan } from "./types";
import { cacheCards, hashToken, readCachedCard } from "./local";

export class TerminalError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function request<T>(url: string, scope?: string, data?: object): Promise<T> {
  const response = await fetch(url, {
    method: data ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", ...(scope ? { "X-Operator": scope } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new TerminalError(response.status, result.error || "Запрос не выполнен.");
  return result;
}

export function expired(error: unknown) {
  return error instanceof TerminalError && [401, 403].includes(error.status);
}

export async function preload(user: Operator, active: () => boolean) {
  let after: string | undefined;
  do {
    const data: { next?: string; cards: { hash: string; card: Card }[] } =
      await request("/api/terminal/bundles" + (after ? "?after=" + after : ""), user.scope);
    if (!active()) return;
    await cacheCards(user, data.cards);
    after = data.next;
  } while (after && active());
}

export async function lookup(user: Operator, qrToken: string) {
  const hash = await hashToken(qrToken);
  if (navigator.onLine) {
    try {
      const card = await request<Card>("/api/terminal/bundles", user.scope, { qrToken });
      await cacheCards(user, [{ hash, card }]);
      return { card, offline: false };
    } catch (error) {
      if (error instanceof TerminalError && error.status < 500) throw error;
    }
  }
  const card = await readCachedCard(user.scope, hash);
  if (!card) throw new TerminalError(0, "Нет связи. Пачка ещё не загружена на устройство. Повторите скан после подключения.");
  return { card, offline: true };
}

export async function deliver(item: Pending) {
  const { clientEventId, operationKeys, qrToken, scope } = item;
  const payload: Scan = { clientEventId, operationKeys, qrToken };
  try {
    const result = await request<{ totalRub: string }>("/api/terminal/work-logs", scope, payload);
    return { success: true, text: "Начислено +" + result.totalRub + " ₽" };
  } catch (error) {
    if (error instanceof TerminalError && [400, 404, 409].includes(error.status)) {
      return { success: false, text: error.message };
    }
    throw error;
  }
}
