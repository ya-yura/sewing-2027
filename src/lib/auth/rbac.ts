import type { UserRole } from "@/generated/prisma/enums";

export const staff = { role: { not: "OWNER" } } as const;

export const roles = {
  OWNER: "Владелец", TECHNOLOGIST: "Технолог", CUTTER: "Закройщик",
  SEAMSTRESS: "Швея", PACKER_QC: "Упаковщик / ОТК",
} satisfies Record<UserRole, string>;

export function permissions(role: UserRole, hideContractPrice = false) {
  const owner = role === "OWNER";
  const tech = role === "TECHNOLOGIST";
  const contractPriceUnit = owner || (tech && !hideContractPrice);
  return {
    manageShop: owner,
    emailLogin: role !== "SEAMSTRESS",
    terminal: role !== staff.role.not,
    orders: role !== "SEAMSTRESS",
    contractPriceUnit,
    createOrders: contractPriceUnit,
    cutOrders: owner || tech || role === "CUTTER",
    splitBundles: owner || tech,
    rates: owner || tech,
    catalog: owner || tech,
    warehouse: owner || tech || role === "CUTTER",
    finances: owner,
    payroll: owner || tech,
    ownWork: role === "SEAMSTRESS",
    kiz: owner || tech || role === "PACKER_QC",
    manageKiz: owner || tech,
    portal: owner,
  };
}

export type WorkspaceRight = "manageShop" | "warehouse" | "catalog" | "orders" | "createOrders" | "cutOrders" | "splitBundles" | "ownWork" | "payroll" | "manageKiz" | "kiz";
