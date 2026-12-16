import { CircleCheck, CircleX, Database, Layers, Scissors } from "lucide-react";
import { RefreshButton } from "@/components/refresh-button";
import { checkHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

export default async function Home() {
  const health = await checkHealth();
  const services = [
    { name: "База данных", technology: "PostgreSQL", Icon: Database, online: health.postgres },
    { name: "Очередь задач", technology: "Redis", Icon: Layers, online: health.redis },
  ];

  return (
    <main className="mx-auto flex min-h-svh max-w-xl flex-col justify-center gap-6 px-4 py-10 sm:px-6">
      <header className="flex items-center gap-3 text-2xl font-bold tracking-tight">
        <Scissors aria-hidden className="size-7 -rotate-12 text-primary" />
        ШвейПоток
        <span className="ml-2 grow border-t-2 border-dashed border-primary/30" />
      </header>
      <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <p className="text-sm text-muted-foreground">Состояние системы</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl" aria-live="polite">
          {health.status === "ok" ? "Сервисы доступны" : "Есть сбой подключения"}
        </h1>
        <ul className="my-6 divide-y border-y">
          {services.map(({ name, technology, Icon, online }) => (
            <li key={technology} className="flex items-center gap-3 py-4">
              <Icon aria-hidden className="size-5 text-muted-foreground" />
              <div className="grow">
                <p className="font-bold">{name}</p>
                <p className="text-sm text-muted-foreground">{technology}</p>
              </div>
              <span className={online ? "text-primary" : "text-destructive"}>
                {online ? <CircleCheck aria-label="Доступно" /> : <CircleX aria-label="Недоступно" />}
              </span>
            </li>
          ))}
        </ul>
        <RefreshButton />
      </section>
    </main>
  );
}
