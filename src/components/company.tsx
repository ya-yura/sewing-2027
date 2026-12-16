"use client";

import { useEffect, useState } from "react";

type Details = { inn: string; name: string; kpp: string | null; legalAddress: string | null };
const hints = {
  idle: "", loading: "Ищем организацию…", filled: "Проверьте реквизиты перед сохранением.",
  manual: "Подсказок нет. Введите реквизиты вручную.",
};

export function Company({ initial, client = false }: { initial?: Partial<Details>; client?: boolean }) {
  const [inn, setInn] = useState(initial?.inn ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [kpp, setKpp] = useState(initial?.kpp ?? "");
  const [address, setAddress] = useState(initial?.legalAddress ?? "");
  const [status, setStatus] = useState<keyof typeof hints>("idle");
  const [suggestion, setSuggestion] = useState("");
  useEffect(() => {
    if (!/^\d{10}$/.test(inn) || (initial && (!client || initial.inn === inn))) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus("loading");
      try {
        const response = await fetch("/api/dadata/party?inn=" + inn, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: Details = await response.json();
        if (controller.signal.aborted) return;
        if (client) setSuggestion(data.name);
        setName(value => value || data.name);
        setKpp(value => value || data.kpp || "");
        setAddress(value => value || data.legalAddress || "");
        setStatus("filled");
      } catch {
        if (!controller.signal.aborted) setStatus("manual");
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [inn, initial, client]);
  return <>
    <div className="fields">
      <label>ИНН организации<input name="inn" value={inn} required={!client} inputMode="numeric" pattern="[0-9]{10}" maxLength={10}
        placeholder="10 цифр" onChange={event => {
          setInn(event.target.value);
          setSuggestion("");
          setStatus("idle");
          if (status === "filled" && !client) { setName(""); setKpp(""); setAddress(""); }
        }} /></label>
      {client ? <label>Наименование<input name="name" required maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
        : <label>КПП<input name="kpp" pattern="[0-9]{4}[0-9A-Z]{2}[0-9]{3}" maxLength={9}
          value={kpp} onChange={event => setKpp(event.target.value.toUpperCase())} /></label>}
    </div>
    {status !== "idle" && <small role="status">{hints[status]}</small>}
    {client && suggestion && suggestion !== name &&
      <button type="button" className="text-link self-start" onClick={() => setName(suggestion)}>Подставить «{suggestion}»</button>}
    {!client && <>
      <label>Название организации<input name="name" required maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
      <label>Юридический адрес<input name="legalAddress" maxLength={500} value={address} onChange={event => setAddress(event.target.value)} /></label>
    </>}
  </>;
}
