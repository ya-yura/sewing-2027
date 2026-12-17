import type { permissions } from "./auth/rbac";

export function productionLinks(rights: ReturnType<typeof permissions>) {
  return [
    ...(rights.ownWork ? [["/terminal/work", "Сканировать пачку"], ["/terminal/earnings", "Мой заработок"]] as const : []),
    ...(rights.catalog ? [["/dashboard/clients", "Заказчики"], ["/dashboard/models", "Модели и техкарты"]] as const : []),
    ...(rights.warehouse ? [["/dashboard/warehouse", "Склад тканей"]] as const : []),
    ...(rights.orders ? [["/dashboard/orders", "Заказы"]] as const : []),
    ...(rights.kiz ? [["/dashboard/packing", "ОТК и упаковка"]] as const : []),
    ...(rights.payroll ? [["/dashboard/payroll", "Зарплата"]] as const : []),
  ];
}

export const sections = {
  rates: "Расценки операций", ownWork: "Моя выработка",
  finances: "Счета за сервис", kiz: "Маркировка КИЗ", portal: "Портал Telegram",
} satisfies Partial<Record<keyof ReturnType<typeof permissions>, string>>;

export const sectionKeys = Object.keys(sections) as (keyof typeof sections)[];
