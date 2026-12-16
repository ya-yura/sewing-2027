import { openDB, type DBSchema } from "idb";
import type { Card, Operator, Pending } from "./types";

type Notice = { scope: string; clientEventId: string; text: string };
type Cached = { scope: string; hash: string; card: Card };
interface LocalDB extends DBSchema {
  queue: { key: string; value: Pending; indexes: { scope: string } };
  notices: { key: string; value: Notice; indexes: { scope: string } };
  cards: { key: [string, string]; value: Cached; indexes: { scope: string } };
}

function openLocal() {
  return openDB<LocalDB>("shveypotok-work", 1, {
    upgrade(db) {
      for (const name of ["queue", "notices", "cards"] as const) {
        const keyPath = name === "cards" ? ["scope", "hash"] : "clientEventId";
        db.createObjectStore(name, { keyPath }).createIndex("scope", "scope");
      }
    },
  });
}

let connection: ReturnType<typeof openLocal> | undefined;
const local = () => connection ??= openLocal();

export async function pending(scope: string) {
  const rows = await (await local()).getAllFromIndex("queue", "scope", scope);
  return rows.sort((a, b) => a.queuedAt - b.queuedAt);
}

export async function enqueue(item: Pending) {
  await (await local()).add("queue", item);
}

export async function removePending(id: string) {
  await (await local()).delete("queue", id);
}

export async function notices(scope: string) {
  const tx = (await local()).transaction("notices", "readwrite");
  const rows = await tx.store.index("scope").getAll(scope);
  for (const row of rows) await tx.store.delete(row.clientEventId);
  await tx.done;
  return rows.map(row => row.text);
}

export async function hashToken(token: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function cacheCards(user: Operator, rows: { hash: string; card: Card }[]) {
  const tx = (await local()).transaction("cards", "readwrite");
  for (const row of rows) {
    await tx.store.put({ ...row, scope: user.scope });
  }
  await tx.done;
}

export async function readCachedCard(scope: string, hash: string) {
  const value = await (await local()).get("cards", [scope, hash]);
  // Срок доступа проверяет экран терминала, включая продление сеанса общего планшета.
  return value?.card;
}

export async function forgetCards(scope: string) {
  const tx = (await local()).transaction("cards", "readwrite");
  const keys = await tx.store.index("scope").getAllKeys(scope);
  for (const key of keys) await tx.store.delete(key);
  await tx.done;
}

export async function registerRetry(scope: string) {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration && "sync" in registration) {
    const sync = registration.sync as { register: (tag: string) => Promise<void> };
    await sync.register("scans:" + scope);
  }
}
