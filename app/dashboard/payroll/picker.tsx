import { useEffect, useState } from "react";
import type { Choice } from "@/components/data-table";

export function BundlePicker() {
  const [query, search] = useState("");
  const [items, setItems] = useState<Choice[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/payroll/bundles?q=" + encodeURIComponent(query.trim()), { signal: controller.signal });
        if (!response.ok) throw new Error();
        setItems(await response.json());
      } catch { if (!controller.signal.aborted) setError(true); }
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query]);
  return <div className="fields">
    <label>Поиск пачки по коду или заказу<input placeholder="Необязательно" maxLength={110} value={query}
      onChange={event => { search(event.target.value); setItems([]); setError(false); }} /></label>
    <label>Пачка<select name="bundleId" required={!!query.trim()}>
      <option value="">{error ? "Ошибка поиска" : query.trim() ? "Выберите пачку из списка" : "Без привязки"}</option>
      {items.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
    </select></label>
  </div>;
}
