import Link from "next/link";
import { Terminal } from "@/components/terminal";

export default async function TerminalPage({ searchParams }: { searchParams: Promise<{ code?: string; shared?: string }> }) {
  const { code, shared } = await searchParams;
  return <>
    <h1>Терминал цеха</h1>
    <Terminal initial={typeof code === "string" ? code.slice(0, 10) : ""} shared={shared === "1"} />
    <Link className="text-link" href="/help?topic=scan">Как войти и отметить работу</Link>
    <Link className="text-link" href="/login">Войти по электронной почте</Link>
  </>;
}
