"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { send, message } from "@/components/form";

export function Access({ id, token, app, bot }: { id: string; token: string; app: string; bot: string }) {
  const [current, setCurrent] = useState(token);
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  function link(label: string, value: string) {
    return <label>{label}<div className="tools">
      <input className="min-w-0 flex-1" readOnly value={value} onFocus={e => e.currentTarget.select()} />
      <button className="secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(value); setStatus("Ссылка скопирована."); }
        catch { setStatus("Выделите ссылку и скопируйте вручную."); }
      }}>Копировать</button>
    </div></label>;
  }
  return <section className="stack border-t pt-4">
    <h2>Доступ заказчика</h2>
    {link("Веб-портал", new URL("/portal/" + current, app).href)}
    {bot ? link("Приглашение в Telegram", "https://t.me/" + bot + "?start=" + current) :
      <small>Для приглашений настройте имя Telegram-бота и секрет вебхука.</small>}
    <small>Ссылка открывает данные заказчика без пароля. Передавайте её только представителю заказчика.</small>
    <button className="secondary self-start" disabled={busy} onClick={async () => {
      if (!confirm("Отозвать старые ссылки и отключить чат Telegram?")) return;
      setBusy(true);
      try {
        const response = await send("/api/clients/portal", { id });
        setCurrent((await response.json()).portalToken);
        router.refresh();
        setStatus("Ссылки обновлены. Отправьте заказчику новое приглашение.");
      } catch (reason) { setStatus(message(reason)); }
      finally { setBusy(false); }
    }}>Обновить ссылки</button>
    {status && <p role="status">{status}</p>}
  </section>;
}
