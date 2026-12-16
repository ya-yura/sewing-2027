import Link from "next/link";
import { Credentials, Form } from "@/components/form";

export default function Login() {
  return <>
    <h1>Вход в кабинет</h1>
    <Form url="/api/auth/login" submit="Войти" destination="/dashboard"><Credentials existing /></Form>
    <Link className="secondary" href="/terminal">Войти по ПИН или бейджу</Link>
    <Link className="text-link" href="/register">Зарегистрировать цех</Link>
  </>;
}
