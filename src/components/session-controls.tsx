"use client";

import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { send } from "./form";
import { idleSeconds } from "@/lib/auth/terminal";

export function SessionControls({ terminal }: { terminal?: string }) {
  const [seconds, setSeconds] = useState(idleSeconds);
  const [error, setError] = useState(false);
  const destination = terminal ? "/terminal?code=" + terminal + "&shared=1" : "/login";
  useEffect(() => {
    if (!terminal) return;
    let deadline = Date.now() + idleSeconds * 1000;
    let lastSent = 0;
    let closing = false;
    function tick() {
      if (closing) return;
      const left = Math.ceil((deadline - Date.now()) / 1000);
      if (left <= 0) {
        closing = true;
        window.location.replace(destination);
      } else setSeconds(left);
    }
    function activity() {
      tick();
      if (closing) return;
      if (Date.now() - lastSent < 350) return;
      deadline = Date.now() + idleSeconds * 1000;
      setSeconds(idleSeconds);
      lastSent = Date.now();
      void send("/api/auth/activity", {}).catch(() => window.location.replace(destination));
    }
    const events = ["pointerdown", "keydown", "input", "submit", "cancel", "click", "touchmove", "wheel"];
    for (const event of events) document.addEventListener(event, activity, true);
    document.addEventListener("visibilitychange", tick);
    const interval = setInterval(tick, 200);
    activity();
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
      for (const event of events) document.removeEventListener(event, activity, true);
    };
  }, [terminal, destination]);

  return <>
    {terminal && <strong className="timer" role="timer">Выход через {seconds} с</strong>}
    <button className="exit" onClick={async () => {
      try {
        await send("/api/auth/logout", {});
        window.location.replace(destination);
      } catch { setError(true); }
    }}><LogOut size={18} aria-hidden />Выйти</button>
    {error && <span role="alert">Не удалось выйти. Повторите.</span>}
  </>;
}
