"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen } from "lucide-react";

const topics: Record<string, string> = {
  clients: "client", employees: "staff", profile: "staff", models: "model",
  warehouse: "stock", payroll: "pay", packing: "pack", orders: "order",
};

export function HelpLink() {
  const path = usePathname();
  const section = path.split("/")[2] ?? "";
  const topic = path.endsWith("/cut") ? "cut" : path.endsWith("/kiz") ? "codes" : topics[section];
  return <Link className="flex items-center gap-2" href={topic ? "/help?topic=" + topic : "/help"}>
    <BookOpen size={17} />Справка
  </Link>;
}
