"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Camera as CameraIcon, PackageCheck, Printer } from "lucide-react";
import { Camera } from "@/components/camera";
import { send, message } from "@/components/form";
import type { PackingCard } from "@/lib/kiz/packing";
import { wedge } from "@/lib/kiz/scanner";
import { readToken } from "@/lib/terminal/scanner";

type Result = { card: PackingCard; ticket?: string; warning?: string };
async function submit(data: object): Promise<Result> {
  return (await send("/api/packing", data)).json();
}

function Downloads({ ticket }: { ticket: string }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const res = await fetch(ticket, { signal: controller.signal, cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (data.ready) setReady(true);
        else if (Date.now() - start > 120000) setError("Нет ответа воркера. Повторите печать.");
        else timer = setTimeout(check, 800);
      } catch (reason) { if (!controller.signal.aborted) setError(message(reason)); }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [ticket]);
  if (error) return <p className="problem" role="alert">{error}</p>;
  return ready ? <div className="tools">
    <a className="action" href={ticket + "&format=pdf"}>Скачать PDF</a>
    <a className="secondary" href={ticket + "&format=zpl"}>Скачать ZPL для термопринтера</a>
    <small>203 dpi · Ссылки действуют 15 минут до изменения статуса кодов</small>
  </div> : <p role="status">Готовим этикетки…</p>;
}

export function Station({ today }: { today: string }) {
  const [card, setCard] = useState<PackingCard>();
  const [camera, setCamera] = useState(false);
  const [box, setBox] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [alarm, setAlarm] = useState("");
  const [ok, setOk] = useState("");
  const [ticket, setTicket] = useState("");
  const [composition, setComposition] = useState("");
  const [date, setDate] = useState(today);
  const [height, setHeight] = useState("40");
  const sound = useRef<AudioContext | null>(null);
  const chain = useRef(Promise.resolve());
  const blocked = useRef(false);
  const pending = useRef(0);

  function beep(fail: boolean) {
    if (!window.AudioContext) return;
    const ctx = sound.current ??= new AudioContext();
    void ctx.resume().catch(() => {});
    const tone = ctx.createOscillator(), gain = ctx.createGain();
    tone.frequency.value = fail ? 260 : 1000;
    tone.type = fail ? "square" : "sine";
    gain.gain.value = fail ? 0.45 : 0.15;
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + (fail ? 0.65 : 0.12));
  }
  useEffect(() => () => { void sound.current?.close(); }, []);

  function run(action: string, fields: object) {
    if (blocked.current) return;
    pending.current++;
    setBusy(true);
    chain.current = chain.current.then(async () => {
      if (blocked.current) return;
      setError(""); setOk("");
      if (action === "open") {
        setCard(undefined); setBox(""); setTicket(""); setComposition("");
      }
      const result = await submit({ action, ...fields });
      setCard(result.card);
      setTicket(result.ticket ?? "");
      setError(result.warning ?? "");
      if (action === "verify") {
        setOk("Ок: " + result.card.verified + " из " + result.card.qtyCurrent);
        beep(false);
      }
    }).catch(reason => {
      if (action !== "verify") return setError(message(reason));
      blocked.current = true;
      setAlarm(message(reason));
      beep(true);
    }).finally(() => { if (--pending.current === 0) setBusy(false); });
  }

  function scan(value: string) {
    if (blocked.current) return;
    const token = readToken(value);
    if (!card || token && card.verified === card.qtyCurrent) {
      if (!token) return setError("Сначала отсканируйте QR-код пачки.");
      setCamera(false);
      run("open", { qrToken: token });
    } else if (!box && !value.startsWith("01") && !value.startsWith("]d2") && !token && value.length <= 64) {
      setBox(value.trim()); setError("");
    } else if (!box) setError("Сначала задайте короб.");
    else run("verify", { qrToken: card.qrToken, boxCode: box, scan: value });
  }
  const receive = useEffectEvent(scan);
  useEffect(() => {
    const read = wedge();
    function key(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && event.target.closest("input,textarea,select,[contenteditable=true]")) return;
      if (event.ctrlKey && event.code === "BracketRight") event.preventDefault();
      const value = read(event, performance.now());
      if (value) {
        event.preventDefault();
        event.stopPropagation();
        receive(value);
      }
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const need = card ? card.qtyCurrent - card.verified - card.printed.length : 0;
  const count = card?.damaged ? Math.min(1, need) : need;
  return <>
    {alarm && <div role="alertdialog" aria-modal="true" className="fixed inset-0 z-50 grid place-content-center gap-6 bg-red-700 p-6 text-center text-white">
      <strong className="text-4xl">СТОП! ПЕРЕСОРТ ИЛИ ДУБЛЬ!</strong>
      <p>{alarm.startsWith("СТОП") ? "Отложите изделие и проверьте пачку и этикетку." : alarm}</p>
      <button className="secondary" autoFocus onClick={() => { blocked.current = false; setAlarm(""); setOk(""); }}>Проверено, продолжить</button>
    </div>}
    {error && <p className="problem" role="alert">{error}</p>}
    {!card ? <section className="sheet stack">
      <h2>Сканируйте QR готовой пачки</h2>
      <p>Поднесите маршрутный лист к 2D-сканеру или включите камеру.</p>
      <button className="action self-start" disabled={busy} onClick={() => setCamera(!camera)}><CameraIcon size={20} />{camera ? "Закрыть камеру" : "Сканировать камерой"}</button>
      {camera && <Camera onCode={value => { setCamera(false); scan(value); }} onError={() => { setCamera(false); setError("Нет доступа к камере."); }} />}
      <form className="bar items-end" onSubmit={e => {
        e.preventDefault();
        scan(String(new FormData(e.currentTarget).get("qr")));
      }}>
        <label className="grow">Или вставьте содержимое QR<input name="qr" required /></label>
        <button className="secondary" disabled={busy}>Открыть пачку</button>
      </form>
    </section> : <>
      <section className="sheet stack">
        <div className="bar"><h2>{card.model} · {card.code}</h2>
          <button className="secondary" disabled={busy} onClick={() => { setCard(undefined); setError(""); }}>Другая пачка</button></div>
        <b className="text-xl">{card.color} · {card.size} · {card.qtyCurrent} шт.</b>
        <small>Заказ № {card.number} · GTIN {card.gtin14} · Штрихкод {card.mpBarcode}</small>
      </section>
      {card.verified < card.qtyCurrent && <section className="sheet stack">
        <h2 className="flex items-center gap-2"><Printer size={21} /> Печать этикеток</h2>
        <form className="stack" onSubmit={e => {
          e.preventDefault();
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") || "reserve";
          run(action, { qrToken: card.qrToken, date, composition, height, count: action === "reserve" ? count : card.printed.length });
        }}>
          <div className="fields">
            <label>Состав<input required maxLength={80} value={composition} onChange={e => setComposition(e.target.value)} placeholder="Например, 100% хлопок" /></label>
            <label>Дата производства<input required type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
            <label>Этикетка<select value={height} onChange={e => setHeight(e.target.value)}><option value="40">58 × 40 мм</option><option value="60">58 × 60 мм</option></select></label>
          </div>
          <div className="tools">
            {count > 0 && <button className="action" value="reserve" disabled={busy}>Взять коды в печать ({count} шт.)</button>}
            {!!card.printed.length && <button className="secondary" value="reprint" disabled={busy}>Повторить печать ({card.printed.length} шт.)</button>}
          </div>
        </form>
        {ticket && <Downloads key={ticket} ticket={ticket} />}
      </section>}
      <section className="sheet stack">
        <h2 className="flex items-center gap-2"><PackageCheck size={22} /> Проверка и упаковка</h2>
        <div className="rounded-xl bg-emerald-100 p-4 text-2xl font-bold text-emerald-950" role="status">
          {ok || "Проверено " + card.verified + " из " + card.qtyCurrent}
          {card.qtyCurrent === card.verified && " · Пачка упакована"}
        </div>
        {card.verified === card.qtyCurrent ? <p>Сканируйте QR следующей пачки.</p> :
          box ? <div className="bar"><b>Короб {box} · Сканируйте этикетки</b>
          <button className="secondary" disabled={busy} onClick={() => { setBox(""); setOk(""); }}>Сменить короб</button></div>
          : <form className="bar items-end" onSubmit={e => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get("box")).trim();
            if (value && !/^01\d{14}21/.test(value)) { setBox(value); setError(""); }
          }}>
            <label className="grow">Отсканируйте короб или введите номер<input name="box" maxLength={64} required placeholder="BOX-001" /></label>
            <button disabled={busy} className="secondary">Задать короб</button>
          </form>}
        <p>Напечатано, ожидает проверки — {card.printed.length} · Брак — {card.damaged}</p>
        {card.printed.map(row => <div key={row.id} className="bar border-t py-2">
          <code className="break-all">{row.kizCi}</code>
          <button className="text-link" disabled={busy} onClick={() => {
            if (confirm("Списать этикетку …" + row.kizCi.slice(-6) + " как испорченную?")) run("damage", { qrToken: card.qrToken, id: row.id });
          }}>Лента замята / Испорчена</button>
        </div>)}
      </section>
    </>}
  </>;
}
