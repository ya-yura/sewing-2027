// В кэше только обезличенная HTML-оболочка и локальные файлы сборки.
const version = "shveypotok-terminal-v1";
const pages = ["/terminal/work", "/terminal/earnings"];
const staticFile = path => path.startsWith("/_next/static/") || /^\/terminal\/icon-\d+\.png$/.test(path);

async function cacheShell(cache, path) {
  const response = await fetch(path, { credentials: "omit", cache: "reload" });
  if (!response.ok || response.redirected) throw new Error("Не удалось загрузить терминал");
  const html = await response.clone().text();
  const assets = new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match => match[1]));
  await cache.addAll([...assets]);
  await cache.put(path, response);
}

self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(version);
  await Promise.all(pages.map(path => cacheShell(cache, path)));
  await cache.addAll(["/terminal/icon-192.png", "/terminal/icon-512.png"]);
  await self.skipWaiting();
})()));

self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith("shveypotok-terminal-") && key !== version) await caches.delete(key);
  }
  await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET") return;
  if (request.mode === "navigate" && pages.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(version);
      try {
        const response = await fetch(request);
        if (response.ok && !response.redirected) await cache.put(url.pathname, response.clone());
        return response;
      } catch {
        return await cache.match(url.pathname) || Response.error();
      }
    })());
  } else if (staticFile(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(version);
      const saved = await cache.match(request);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
  }
});

// Если вкладка уже закрыта, доставляем подтверждения только под той же сессией сотрудника.
function read(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function backgroundDelivery(scope) {
  const windows = await self.clients.matchAll({ type: "window" });
  if (windows.some(client => client.visibilityState === "visible")) {
    for (const client of windows) client.postMessage("sync-scans");
    return;
  }
  const db = await read(indexedDB.open("shveypotok-work"));
  try {
    if (!db.objectStoreNames.contains("queue")) return;
    const rows = await read(db.transaction("queue").objectStore("queue").index("scope").getAll(scope));
    for (const { qrToken, operationKeys, clientEventId } of rows) {
      const response = await fetch("/api/terminal/work-logs", {
        method: "POST", credentials: "same-origin", signal: AbortSignal.timeout(10000),
        headers: { "content-type": "application/json", "x-operator": scope },
        body: JSON.stringify({ qrToken, operationKeys, clientEventId }),
      });
      if ([401, 403].includes(response.status)) return;
      if (!response.ok && ![400, 404, 409].includes(response.status)) throw new Error("Повторить отправку");
      const data = await response.json();
      const tx = db.transaction(["queue", "notices"], "readwrite");
      tx.objectStore("notices").put({
        scope, clientEventId, text: response.ok ? "Начислено +" + data.totalRub + " ₽" : data.error,
      });
      tx.objectStore("queue").delete(clientEventId);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    }
  } finally {
    db.close();
    for (const client of windows) client.postMessage("sync-scans");
  }
}

self.addEventListener("sync", event => {
  if (event.tag.startsWith("scans:")) event.waitUntil(backgroundDelivery(event.tag.slice(6)));
});
