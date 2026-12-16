"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="grid min-h-svh place-content-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-bold">Не удалось загрузить страницу</h1>
      <Button onClick={reset}>Повторить попытку</Button>
    </main>
  );
}
