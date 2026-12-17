"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { message, send } from "@/components/form";
import type { Issue } from "@/lib/kiz/parser";

export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => { if (!document.hidden) router.refresh(); };
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);
  return <button className="secondary" onClick={() => router.refresh()}>Обновить</button>;
}

export function Upload({ path, orderId }: { path: string; orderId: string }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  return <details>
    <summary className="text-link">Загрузить файл КИЗ (CSV)</summary>
    <form className="stack mt-4" onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      const form = e.currentTarget;
      const body = new FormData(form);
      body.set("orderId", orderId);
      setBusy(true);
      try {
        const res = await send(path, body);
        const data = await res.json();
        setStatus(`Добавлено — ${data.inserted} · Повторы — ${data.duplicates} · Ошибки — ${data.errorCount}` +
          data.errors.map((row: Issue) => "\nСтрока " + row.line + " — " + row.message).join(""));
        form.reset();
      } catch (reason) { setStatus(message(reason)); }
      finally { setBusy(false); }
    }}>
      <label>CSV до 10 МБ с разделителями GS<input type="file" name="file" accept=".csv" required /></label>
      <button className="action self-start" disabled={busy}>{busy ? "Проверка…" : "Передать коды в цех"}</button>
      <p role="status" className="whitespace-pre-line">{status}</p>
    </form>
  </details>;
}
