import type { UserRole } from "@/generated/prisma/enums";

export const staff = { role: { not: "OWNER" } } as const;

export const roles = {
  OWNER: "Владелец", TECHNOLOGIST: "Технолог", CUTTER: "Закройщик",
  SEAMSTRESS: "Швея", PACKER_QC: "Упаковщик / ОТК",
} satisfies Record<UserRole, string>;

export function permissions(role: UserRole, hideContractPrice = false) {
  const owner = role === "OWNER";
  const tech = role === "TECHNOLOGIST";
  return {
    manageShop: owner,
    emailLogin: role !== "SEAMSTRESS",
    terminal: role !== staff.role.not,
    orders: role !== "SEAMSTRESS",
    contractPriceUnit: owner || (tech && !hideContractPrice),
    rates: owner || tech,
    catalog: owner || tech,
    warehouse: owner || tech || role === "CUTTER",
    finances: owner,
    payroll: owner,
    ownWork: role === "SEAMSTRESS",
    kiz: owner || role === "PACKER_QC",
    portal: owner,
  };
}
