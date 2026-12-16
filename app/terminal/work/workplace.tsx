"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Decimal from "decimal.js";
import { CheckCircle2, Clock3, ScanQrCode, ScanLine } from "lucide-react";
import { Camera } from "@/components/camera";
import { expired, lookup, preload, TerminalError } from "@/lib/terminal/api";
import { readToken, scanBuffer } from "@/lib/terminal/scanner";
import type { Operator, Pending, Scan } from "@/lib/terminal/types";

type Props = {
  user: Operator; queue: Pending[]; revision: number; submit: (scan: Scan) => Promise<void>;
  lock: () => void; clear: () => void;
};

export function Workplace({ user, queue, revision, submit, lock, clear }: Props) {
  const [camera, setCamera] = useState(false);
  const [token, setToken] = useState("");
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof lookup>>>();
  const card = loaded?.card;
  const [selected, select] = useState<string[]>([]);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  function scan(text: string) {
    if (submitting.current) return;
    setCamera(false);
    const qr = readToken(text);
    if (!qr) { setError("Это не QR пачки. Проверьте маршрутный лист."); return; }
    if (qr === token && card) { setError(""); return; }
    clear();
    setError("");
    select([]);
    setLoaded(undefined);
    setToken(qr);
  }
  const receive = useEffectEvent(scan);
  useEffect(() => {
    const buffer = scanBuffer();
    function keydown(event: KeyboardEvent) {
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable ||
        target.matches("input:not([type=checkbox]),textarea,select"));
      const value = buffer(event, event.timeStamp, typing);
      if (!value) return;
      event.preventDefault();
      event.stopPropagation();
      receive(value);
    }
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  }, []);

  useEffect(() => {
    let active = true;
    async function refresh() {
      if (!navigator.onLine) return;
      try {
        await preload(user, () => active);
        if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
          await navigator.serviceWorker.ready;
          if (!navigator.serviceWorker.controller) {
            await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
          }
          if (!active) return;
          await import("@zxing/browser");
          if (active) setCached(true);
        }
      } catch (reason) { if (active && expired(reason)) lock(); }
    }
    void refresh();
    window.addEventListener("online", refresh);
    return () => { active = false; window.removeEventListener("online", refresh); };
  }, [user, lock]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    async function refresh() {
      try {
        const result = await lookup(user, token);
        if (!active) return;
        setLoaded(result);
        select(keys => keys.filter(key => result.card.tasks.some(task => task.operationKey === key && !task.done)));
      } catch (reason) {
        if (!active) return;
        if (expired(reason)) { lock(); return; }
        setToken("");
        setLoaded(undefined);
        setError(reason instanceof TerminalError ? reason.message : "Не удалось открыть карточку. Повторите скан.");
      }
    }
    void refresh();
    window.addEventListener("online", refresh);
    return () => { active = false; window.removeEventListener("online", refresh); };
  }, [user, token, revision, lock]);

  const waiting = new Set(queue.filter(item => item.qrToken === token).flatMap(item => item.operationKeys));
  const sum = card?.tasks.filter(task => selected.includes(task.operationKey)).reduce(
    (total, task) => total.plus(task.amount), new Decimal("0")).toFixed(2);
  async function confirm() {
    if (!selected.length || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await submit({ qrToken: token, operationKeys: selected, clientEventId: crypto.randomUUID() });
      select([]);
    } catch { setError("Не удалось сохранить скан. Проверьте свободное место и повторите."); }
    finally { submitting.current = false; setBusy(false); }
  }

  return <>
    {error && <p className="notice warn" role="alert">{error}</p>}
    {camera ? <>
      <Camera onCode={scan} onError={() => { setCamera(false); setError("Разрешите доступ к камере или используйте сканер."); }} />
      <button className="secondary" onClick={() => setCamera(false)}>Отменить сканирование</button>
    </> : !card ? <div className="scanner">
      <ScanLine size={74} strokeWidth={1.4} className="mx-auto text-primary" />
      <h1 className="text-center">{token ? "Открываем пачку…" : "Сканируйте QR пачки"}</h1>
      <p className="text-center text-muted-foreground">Сканер USB или Bluetooth</p>
      <button className="action mt-8" onClick={() => setCamera(true)}><ScanQrCode />Сканировать камерой</button>
      {cached && <small className="text-center">Пачки доступны офлайн</small>}
    </div> : <>
      <section className="sheet">
        <p className="eyebrow">{card.code} · {card.qty} шт.</p>
        <h1>{card.model}</h1>
        <p className="mt-2 text-lg">{card.color} · Размер {card.size}</p>
        {loaded.offline && <small>Данные последней загрузки</small>}
      </section>
      <div className="grid gap-3">
        {!card.tasks.length && <p>В техкарте нет операций.</p>}
        {card.tasks.map(task => {
          const key = task.operationKey;
          const queued = waiting.has(key);
          const checked = selected.includes(key);
          return <label className={"operation" + (task.done || queued ? " done" : "")} key={key}>
            {task.done ? <CheckCircle2 aria-hidden /> : queued ? <Clock3 aria-hidden /> :
              <input type="checkbox" checked={checked} disabled={busy || (!checked && selected.length >= 3)}
                onChange={() => select(checked ? selected.filter(value => value !== key) : [...selected, key])} />}
            <span>{task.name}
              {task.done ? <small>Выполнено: {task.done.by} в {task.done.time}</small> : queued && <small>В очереди</small>}
            </span>
            {!task.done && !queued && <b className="money">{task.amount} ₽</b>}
          </label>;
        })}
      </div>
      <div className="station-bottom">
        <button className="action" disabled={busy || !selected.length} onClick={confirm}>
          {busy ? "Сохраняем…" : selected.length ? "Выполнено (+" + sum + " ₽)" : "Выберите до 3 операций"}
        </button>
        <button disabled={busy} className="secondary" onClick={() => { setCamera(true); setError(""); }}>
          <ScanQrCode />Сканировать камерой
        </button>
      </div>
    </>}
  </>;
}
