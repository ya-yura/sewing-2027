"use client";

import { useEffect, useState } from "react";

type Details = { inn: string; name: string; kpp: string | null; legalAddress: string | null };
const hints = {
  idle: "", loading: "Ищем организацию…", filled: "Проверьте реквизиты перед регистрацией.",
  manual: "Подсказок нет. Введите реквизиты вручную.",
};

export function Company({ initial }: { initial?: Details }) {
  const [inn, setInn] = useState(initial?.inn ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [kpp, setKpp] = useState(initial?.kpp ?? "");
  const [address, setAddress] = useState(initial?.legalAddress ?? "");
  const [status, setStatus] = useState<keyof typeof hints>("idle");
  useEffect(() => {
    if (!/^\d{10}$/.test(inn) || initial) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus("loading");
      try {
        const response = await fetch("/api/dadata/party?inn=" + inn, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: Details = await response.json();
        if (controller.signal.aborted) return;
        setName(value => value || data.name);
        setKpp(value => value || data.kpp || "");
        setAddress(value => value || data.legalAddress || "");
        setStatus("filled");
      } catch {
        if (!controller.signal.aborted) setStatus("manual");
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [inn, initial]);
  return <>
    <div className="fields">
      <label>ИНН организации<input name="inn" value={inn} required inputMode="numeric" pattern="[0-9]{10}" maxLength={10}
        placeholder="10 цифр" onChange={event => {
          setInn(event.target.value);
          setStatus("idle");
          if (status === "filled") { setName(""); setKpp(""); setAddress(""); }
        }} /></label>
      <label>КПП<input name="kpp" pattern="[0-9]{4}[0-9A-Z]{2}[0-9]{3}" maxLength={9}
        value={kpp} onChange={event => setKpp(event.target.value.toUpperCase())} /></label>
    </div>
    {status !== "idle" && <small role="status">{hints[status]}</small>}
    <label>Название организации<input name="name" required maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
    <label>Юридический адрес<input name="legalAddress" maxLength={500} value={address} onChange={event => setAddress(event.target.value)} /></label>
  </>;
}
