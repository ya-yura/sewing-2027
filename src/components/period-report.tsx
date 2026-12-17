export function PeriodReport({ action, clientId, today }: { action: string; clientId?: string; today: string }) {
  return <form className="stack" action={action} method="get">
    <h2>Отчёт по сырью за период</h2>
    {clientId && <input type="hidden" name="clientId" value={clientId} />}
    <div className="fields">
      <label>С<input type="date" name="start" defaultValue={today.slice(0, 8) + "01"} required /></label>
      <label>По включительно<input type="date" name="end" defaultValue={today} required /></label>
    </div>
    <div className="tools">
      <button className="action" name="type" value="pdf">Скачать PDF</button>
      <button className="secondary" name="type" value="xlsx">Скачать XLSX</button>
    </div>
  </form>;
}
