"use client";

import { useState, type ReactNode } from "react";

export async function send(url: string, data: object, method = "POST") {
  const response = await fetch(url, data instanceof FormData ? { method, body: data }
    : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Не удалось выполнить запрос.");
  }
  return response;
}

export function message(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError) ? error.message : "Проверьте соединение и повторите.";
}

export function Form({ url, submit, children, destination, confirmDelete }: {
  url: string; submit: string; children?: ReactNode; destination?: string; confirmDelete?: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="stack" onSubmit={async event => {
    event.preventDefault();
    if (busy || (confirmDelete && !window.confirm(confirmDelete))) return;
    const form = event.currentTarget;
    const data: Record<string, FormDataEntryValue | boolean> = Object.fromEntries(new FormData(form));
    for (const box of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name]')) data[box.name] = box.checked;
    setError("");
    setBusy(true);
    try {
      await send(url, data, confirmDelete ? "DELETE" : "POST");
      window.location.replace(destination ?? window.location.pathname);
    } catch (reason) {
      setError(message(reason));
      setBusy(false);
    }
  }}>
    {children}
    {error && <p className="problem" role="alert">{error}</p>}
    <button className={confirmDelete ? "danger" : "action"} disabled={busy}>{busy ? "Подождите…" : submit}</button>
  </form>;
}

export function Credentials({ existing = false, email = "" }: { existing?: boolean; email?: string }) {
  return <>
    <label>Электронная почта<input type="email" name="email" autoComplete="username" required defaultValue={email} /></label>
    <label>Пароль<input type="password" name="password" required minLength={existing ? 1 : 10}
      autoComplete={existing ? "current-password" : "new-password"} />
      {!existing && <small>От 10 символов, до 72 байт</small>}</label>
  </>;
}
