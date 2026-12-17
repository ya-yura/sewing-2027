"use client";

import { useEffect, useState } from "react";
import { LogOut, ScanLine, Wallet } from "lucide-react";
import { useOperator } from "./use-operator";
import { useQueue } from "./use-queue";
import { Report } from "./earnings/report";
import { Workplace } from "./work/workplace";
import type { Operator } from "@/lib/terminal/types";

type Mode = "work" | "earnings";
type Props = { mode: Mode; user: Operator; lock: () => void; afterScan: () => void; countdown: boolean; seconds: number };

function Screen({ mode, user, lock, afterScan, countdown, seconds }: Props) {
  const { queue, messages, ready, revision, submit, clear } = useQueue(user.scope, afterScan, lock);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const change = () => setOffline(!navigator.onLine);
    change();
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  return <div className="stack">
    <header className="station-bar">
      <button className="tools" onClick={() => window.location.assign(mode === "work" ? "/terminal/earnings" : "/terminal/work")}>
        {mode === "work" ? <><Wallet size={22} />Мой заработок</> : <><ScanLine size={22} />К сканеру</>}
      </button>
      {(!countdown || mode === "earnings") && <button className="tools" onClick={lock}><LogOut size={20} />{user.shared ? "Выйти сейчас" : "Выйти"}</button>}
    </header>
    {user.shared && <strong role="timer" className="timer text-center">Выход через {seconds} с</strong>}
    {offline && <div className="notice warn">Нет связи · Работа офлайн</div>}
    {queue.length > 0 && <p className="notice warn" role="status">Ожидает синхронизации (в очереди: {queue.length})</p>}
    {!!messages.length && <div className="notice" role="status">
      {messages.map((text, i) => <p key={i}>{text}</p>)}
      <button className="mt-2 text-link" onClick={clear}>Понятно</button>
    </div>}
    {mode === "earnings" ? <Report revision={revision} scope={user.scope} lock={lock} />
      : countdown ? <button className="action" onClick={lock}>Выйти сейчас</button>
        : ready && <Workplace user={user} queue={queue} revision={revision} submit={submit} lock={lock} clear={clear} />}
    {!countdown && <details className="terms">
      <summary>Как отметить работу</summary>
      <p>Считайте QR с маршрутного листа. Сверьте размер, цвет и количество, отметьте до трёх выполненных операций и проверьте сумму перед подтверждением.</p>
      <p>Если нет связи, дождитесь отправки очереди на этом устройстве под своим именем. Не очищайте данные браузера.</p>
    </details>}
  </div>;
}

export function Station({ mode }: { mode: Mode }) {
  const { user, locked, ...controls } = useOperator();
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/terminal/sw.js", { scope: "/terminal/", updateViaCache: "none" })
        .catch(() => {});
    }
  }, []);
  if (locked) return <p className="notice">Сеанс завершён. Для входа нужна связь.</p>;
  if (!user) return <p role="status">Открываем терминал…</p>;
  return <Screen user={user} mode={mode} {...controls} />;
}
