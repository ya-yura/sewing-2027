import type { permissions } from "./auth/rbac";

export function productionLinks(rights: ReturnType<typeof permissions>) {
  return [
    ...(rights.catalog ? [["clients", "Заказчики"], ["models", "Модели и техкарты"]] as const : []),
    ...(rights.warehouse ? [["warehouse", "Склад тканей"]] as const : []),
  ];
}

export const sections = {
  orders: "Заказы", rates: "Расценки операций", ownWork: "Моя выработка", payroll: "Зарплата",
  finances: "Счета за сервис", kiz: "Маркировка КИЗ", portal: "Портал Telegram",
} satisfies Partial<Record<keyof ReturnType<typeof permissions>, string>>;

export const sectionKeys = Object.keys(sections) as (keyof typeof sections)[];
