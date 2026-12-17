import { workspace } from "@/lib/auth/session";
import { moscowDate } from "@/lib/payroll/calc";
import { Station } from "./station";

export default async function Packing() {
  await workspace("kiz");
  return <div className="stack">
    <header><p className="eyebrow">Маркировка</p><h1>ОТК и упаковка</h1></header>
    <Station today={moscowDate(new Date())} />
  </div>;
}
