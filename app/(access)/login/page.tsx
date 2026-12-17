import Link from "next/link";
import { Credentials, Form } from "@/components/form";

export const dynamic = "force-dynamic";

export default function Login() {
  return <>
    <h1>Вход в кабинет</h1>
    <Form url="/api/auth/login" submit="Войти" destination="/dashboard"><Credentials existing /></Form>
    <Link className="secondary" href="/terminal">Войти по ПИН или бейджу</Link>
    {process.env.REGISTRATION_CLOSED !== "1" && <Link className="text-link" href="/register">Зарегистрировать цех</Link>}
  </>;
}
