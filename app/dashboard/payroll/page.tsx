import Link from "next/link";
import { workspace } from "@/lib/auth/session";
import { accountingDates, filter, iso, presets } from "@/lib/payroll/calc";
import { statement } from "@/lib/payroll/report";
import { Payroll } from "./payroll";

export default async function PayrollPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, rights } = await workspace("payroll");
  const now = new Date();
  const options = presets(now);
  const params = await searchParams;
  const parsed = filter.safeParse({
    start: params.start ?? options[0]!.start, end: params.end ?? options[0]!.end, userId: params.userId || undefined,
  });
  if (!parsed.success) return <div className="stack"><h1>Зарплата</h1>
    <p role="alert">Проверьте даты периода и выбранного сотрудника.</p>
    <Link className="text-link" href="/dashboard/payroll">Сбросить фильтры</Link>
  </div>;
  const report = await db.$transaction(tx => statement(tx, parsed.data), { isolationLevel: "RepeatableRead" });
  return <Payroll key={JSON.stringify(parsed.data)} range={parsed.data} report={report} options={options}
    owner={rights.manageShop} today={iso(new Date(accountingDates(now).today))} />;
}
