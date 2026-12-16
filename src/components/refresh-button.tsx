"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      <RefreshCw aria-hidden className={pending ? "motion-safe:animate-spin" : ""} />
      {pending ? "Проверяем…" : "Проверить снова"}
    </Button>
  );
}
