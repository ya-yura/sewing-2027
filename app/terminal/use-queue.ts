import { useCallback, useEffect, useRef, useState } from "react";
import { deliver, expired } from "@/lib/terminal/api";
import { enqueue, notices, pending, registerRetry, removePending } from "@/lib/terminal/local";
import type { Pending, Scan } from "@/lib/terminal/types";

export function useQueue(scope: string, success: () => void, lock: () => void) {
  const [queue, setQueue] = useState<Pending[]>();
  const [messages, setMessages] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const sending = useRef(false);
  const retryScheduled = useRef(false);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    let changed = false;
    function retry() {
      if (retryScheduled.current) return;
      retryScheduled.current = true;
      void registerRetry(scope).catch(() => { retryScheduled.current = false; });
    }
    try {
      const updates = await notices(scope);
      if (updates.length) {
        setMessages(prev => [...prev, ...updates]);
        changed = true;
      }
      const rows = await pending(scope);
      setQueue(rows);
      for (const item of rows) {
        if (!navigator.onLine) { retry(); break; }
        try {
          const result = await deliver(item);
          await removePending(item.clientEventId);
          retryScheduled.current = false;
          setMessages(prev => [...prev, result.text]);
          setQueue(prev => prev?.filter(row => row.clientEventId !== item.clientEventId));
          changed = true;
          if (result.success) success();
        } catch (error) {
          if (expired(error)) lock();
          else retry();
          break;
        }
      }
    } catch {
      setMessages(["Хранилище недоступно. Разрешите сайту сохранять данные."]);
    } finally {
      if (changed) setRevision(n => n + 1);
      sending.current = false;
    }
  }, [scope, success, lock]);

  useEffect(() => {
    function sync() { void flush(); }
    sync();
    const timer = setInterval(sync, 10000);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    navigator.serviceWorker?.addEventListener("message", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
      navigator.serviceWorker?.removeEventListener("message", sync);
    };
  }, [flush]);

  async function submit(scan: Scan) {
    const item = { ...scan, scope, queuedAt: Date.now() };
    await enqueue(item);
    setQueue(prev => [...(prev ?? []), item]);
    await flush();
  }
  return { queue: queue ?? [], messages, submit, ready: !!queue, revision, clear: () => setMessages([]) };
}
