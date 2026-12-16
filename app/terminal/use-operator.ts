import { useCallback, useEffect, useRef, useState } from "react";
import { clearOperatorSession, finished, identity, idleSeconds } from "@/lib/auth/terminal";
import { expired, request } from "@/lib/terminal/api";
import { forgetCards } from "@/lib/terminal/local";
import type { Operator } from "@/lib/terminal/types";

const idleMs = idleSeconds * 1000;

export function useOperator() {
  const [user, setUser] = useState<Operator>();
  const [locked, setLocked] = useState(false);
  const [seconds, setSeconds] = useState(idleSeconds);
  const [countdown, setCountdown] = useState(false);
  const deadline = useRef(0);
  const closing = useRef(false);

  const lock = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setLocked(true);
    clearOperatorSession();
    if (user) void forgetCards(user.scope).catch(() => {});
    const url = user?.shared ? "/terminal?code=" + user.code + "&shared=1" : "/terminal";
    const leave = () => window.location.replace(url);
    const logout = () => {
      if (!user) { leave(); return; }
      void request("/api/auth/logout", user.scope, {}).then(leave, leave);
    };
    if (!navigator.onLine) window.addEventListener("online", logout, { once: true });
    else logout();
  }, [user]);

  useEffect(() => {
    let active = true;
    async function init() {
      let session: Operator;
      try {
        session = await request<Operator>("/api/terminal/session");
      } catch (error) {
        if (!active) return;
        const stored = sessionStorage.getItem(identity);
        if (!stored || expired(error)) { lock(); return; }
        session = JSON.parse(stored);
      }
      if (!active) return;
      const end = session.shared && Number(sessionStorage.getItem(finished));
      deadline.current = end || session.expiresAt;
      if (Date.now() >= deadline.current) { lock(); return; }
      setCountdown(!!end);
      sessionStorage.setItem(identity, JSON.stringify(session));
      setUser(session);
    }
    if (!user) void init();
    return () => { active = false; };
  }, [user, lock]);

  const afterScan = useCallback(() => {
    if (!user?.shared || closing.current) return;
    deadline.current = Date.now() + idleMs;
    sessionStorage.setItem(finished, String(deadline.current));
    setSeconds(idleSeconds);
    setCountdown(true);
  }, [user]);

  useEffect(() => {
    if (!user || locked) return;
    let last = 0;
    function tick() {
      const remaining = Math.ceil((deadline.current - Date.now()) / 1000);
      if (remaining <= 0) lock();
      else if (user?.shared) setSeconds(remaining);
    }
    function activity() {
      if (!user?.shared || countdown || Date.now() - last < 500) return;
      if (deadline.current <= Date.now()) { lock(); return; }
      last = Date.now();
      deadline.current = last + idleMs;
      sessionStorage.setItem(identity, JSON.stringify({ ...user, expiresAt: deadline.current }));
      setSeconds(idleSeconds);
      if (navigator.onLine) void request("/api/auth/activity", user.scope, {}).catch(error => {
        if (expired(error)) lock();
      });
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    const timer = setInterval(tick, user.shared ? 200 : 1000);
    const events = ["pointerdown", "keydown", "input", "wheel", "touchmove"];
    for (const event of events) document.addEventListener(event, activity, true);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", restore);
    tick();
    return () => {
      clearInterval(timer);
      for (const event of events) document.removeEventListener(event, activity, true);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", restore);
    };
  }, [user, locked, countdown, lock]);

  return { user, locked, seconds, countdown, lock, afterScan };
}
