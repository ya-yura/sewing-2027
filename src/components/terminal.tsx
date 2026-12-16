"use client";

import { useEffect, useRef, useState } from "react";
import { ScanQrCode } from "lucide-react";
import { send, message } from "./form";
import { idleSeconds } from "@/lib/auth/terminal";

export function Terminal({ initial, shared }: { initial: string; shared: boolean }) {
  const [code, setCode] = useState(initial.toUpperCase());
  const [mode, setMode] = useState(shared);
  const [scan, setScan] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  async function login(data: { code: string; badgeToken?: string; pin?: string }, isTerminalMode: boolean) {
    setError("");
    setBusy(true);
    try {
      await send("/api/auth/terminal", { ...data, isTerminalMode });
      window.location.replace("/dashboard");
    } catch (reason) {
      setError(message(reason));
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!scan) return;
    let stopped = false;
    let stop: (() => void) | undefined;
    async function read() {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (stopped || !video.current) return;
      const controls = await new BrowserQRCodeReader().decodeFromVideoDevice(undefined, video.current, (result, _, camera) => {
        if (!result || stopped) return;
        stopped = true;
        camera.stop();
        setScan(false);
        const [shop, badgeToken] = result.getText().split(":");
        if (!shop || !badgeToken || (code && shop !== code)) {
          setError("Бейдж не подходит. Проверьте код цеха.");
          return;
        }
        void login({ code: shop, badgeToken }, mode);
      });
      stop = () => controls.stop();
      if (stopped) stop();
    }
    void read().catch(() => {
      if (!stopped) {
        setScan(false);
        setError("Не удалось открыть камеру. Разрешите доступ к ней или введите ПИН.");
      }
    });
    return () => { stopped = true; stop?.(); };
  }, [scan, code, mode]);

  return <div className="stack">
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const pin = String(new FormData(form).get("pin"));
      form.reset();
      void login({ code, pin }, mode);
    }}>
      <label>Код цеха<input required pattern="[A-F0-9]{10}" maxLength={10} value={code}
        disabled={scan || busy} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="Из профиля цеха" /></label>
      <label className="check"><input type="checkbox" checked={mode} disabled={scan || busy}
        onChange={event => setMode(event.target.checked)} />Режим общего планшета в цеху</label>
      {mode && <small>Автоматический выход через {idleSeconds} секунд бездействия</small>}
      {!scan && <>
        <label>ПИН<input className="pin" name="pin" type="password" autoComplete="off" inputMode="numeric"
          required maxLength={4} pattern="[0-9]{4}" placeholder="••••" /></label>
        <button className="action" disabled={busy}>Войти по ПИН</button>
      </>}
    </form>
    {scan && <video className="w-full rounded-xl" ref={video} muted playsInline />}
    <button className="secondary" disabled={busy} onClick={() => { setError(""); setScan(!scan); }}>
      <ScanQrCode aria-hidden />{scan ? "Отменить сканирование" : "Сканировать QR-бейдж"}
    </button>
    {error && <p role="alert" className="problem">{error}</p>}
  </div>;
}
