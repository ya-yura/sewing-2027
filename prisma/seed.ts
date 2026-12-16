import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { pinCredentials } from "../src/lib/auth/credentials";
import { Prisma, type FabricUnit, type OperationStage } from "../src/generated/prisma/client";
import { getTenantPrisma, getSystemPrisma } from "../src/lib/db";

const tenantId = "0be63a3f-b668-4a2b-a835-4cb76d2a0c7e";
const db = getTenantPrisma(tenantId);
const Decimal = Prisma.Decimal;

type Operation = [name: string, equipment: string, rate: string, seconds: number, stage: OperationStage];
type Supply = {
  client: string;
  inn: string;
  contact: string;
  document: string;
  sku: string;
  name: string;
  material: string;
  unit: FabricUnit;
  width: string;
  norm: string;
  rolls: [color: string, lot: string, documented: string, actual: string][];
  operations: Operation[];
};

const supplies: Supply[] = [
  {
    client: "ООО «Северный стиль» (WB)", inn: "2309000010", contact: "Марина",
    document: "М-15/241", sku: "WB-TS-01", name: "Футболка оверсайз",
    material: "Кулирная гладь, хлопок 180 г/м²", unit: "KG", width: "180.00", norm: "0.285",
    rolls: [
      ["Молочный", "КГ-811", "24.000", "23.950"],
      ["Графит", "КГ-812", "25.500", "25.500"],
    ],
    operations: [
      ["Стачать плечевые срезы", "Оверлок", "12.50", 75, "SEWING"],
      ["Обработать горловину", "Оверлок", "22.00", 130, "SEWING"],
      ["Втачать рукава и стачать бока", "Оверлок", "38.50", 220, "SEWING"],
      ["Подшить низ и рукава", "Распошивальная машина", "25.00", 150, "SEWING"],
      ["Отпарить изделие", "Парогенератор", "10.00", 60, "FINISHING"],
    ],
  },
  {
    client: "ООО «Лён и город» (Ozon)", inn: "2312000020", contact: "Антон",
    document: "М-15/086", sku: "OZ-TR-02", name: "Брюки на резинке",
    material: "Лён с вискозой", unit: "M", width: "150.00", norm: "1.650",
    rolls: [
      ["Песочный", "ЛВ-310", "80.000", "79.850"],
      ["Оливковый", "ЛВ-311", "65.000", "65.000"],
    ],
    operations: [
      ["Обработать карманы", "Прямострочная машина", "48.00", 280, "SEWING"],
      ["Стачать боковые, шаговые и средние срезы", "Оверлок", "56.50", 320, "SEWING"],
      ["Притачать пояс с резинкой", "Прямострочная машина", "42.00", 245, "SEWING"],
      ["Подшить низ брюк", "Прямострочная машина", "19.00", 110, "SEWING"],
      ["Отутюжить брюки", "Утюжильный стол", "18.50", 105, "FINISHING"],
    ],
  },
];

const finalOperations: Operation[] = [
  ["Проверить швы и размеры", "Стол ОТК", "9.50", 60, "QC"],
  ["Сложить и упаковать", "Упаковочный стол", "8.00", 50, "PACKING"],
];

async function seed() {
  if (process.env.NODE_ENV === "production") throw new Error("Демо-цех отключён в рабочей среде.");
  if (await db.tenant.findFirst({ select: { id: true } })) {
    console.log("Демо-цех уже существует. Данные сохранены без изменений.");
    return;
  }

  const technologistId = randomUUID();
  const staff = [
    { fullName: "Ирина Волкова", role: "OWNER", email: "owner@master.example" },
    { id: technologistId, fullName: "Ольга Климова", role: "TECHNOLOGIST", email: "tech@master.example" },
    { fullName: "Сергей Орлов", role: "CUTTER" },
    { fullName: "Елена Морозова", role: "SEAMSTRESS" },
    { fullName: "Анна Соколова", role: "SEAMSTRESS" },
    { fullName: "Дарья Белова", role: "SEAMSTRESS" },
    { fullName: "Нина Лебедева", role: "PACKER_QC" },
  ] as const;
  const pins = new Set<string>();
  function nextPin() {
    let value: string;
    do { value = String(randomInt(10000)).padStart(4, "0"); } while (pins.has(value));
    pins.add(value);
    return value;
  }
  const access = staff.map(person => ({
    person,
    secret: "email" in person ? randomBytes(15).toString("base64url") : nextPin(),
  }));
  // Хеширование выполняем до открытия транзакции.
  const users = await Promise.all(access.map(async ({ person, secret }, index) => {
    const auth = "email" in person ? { passwordHash: await hash(secret, 12) } : await pinCredentials(tenantId, secret);
    const badge = person.role === "OWNER" ? {} : { badgeToken: randomUUID(), employeeNumber: String(index) };
    return { ...person, ...auth, ...badge, tenantId };
  }));

  await db.$transaction(async tx => {
    await tx.tenant.create({
      data: {
        id: tenantId, name: "ООО ШвейМастер", inn: "2308000030", kpp: "230801001",
        legalAddress: "г. Краснодар, ул. Примерная, д. 12", planTier: "PRO",
        settingsJson: { timezone: "Europe/Moscow" },
      },
    });
    await tx.user.createMany({ data: users });

    for (const supply of supplies) {
      const { id: clientId } = await tx.client.create({
        select: { id: true },
        data: { tenantId, name: supply.client, inn: supply.inn, contactName: supply.contact },
      });
      const { id: modelId } = await tx.model.create({
        select: { id: true },
        data: {
          tenantId, clientId, skuInternal: supply.sku, name: supply.name,
          sizesJson: ["42", "44", "46", "48", "50"],
          colorsJson: supply.rolls.map(([color]) => color),
          consumptionNormsJson: { material: supply.material, unit: supply.unit, qty: supply.norm },
        },
      });
      await tx.techOperation.createMany({
        data: [...supply.operations, ...finalOperations].map(([name, equipment, rate, normSeconds, stage], index) => ({
          tenantId, modelId, seqOrder: index + 1, name, equipment, rateRub: new Decimal(rate), normSeconds, stage,
        })),
      });
      const { id: m15ReceiptId } = await tx.m15Receipt.create({
        select: { id: true },
        data: {
          tenantId, clientId, docNumber: supply.document, docDate: new Date("2026-12-15"),
          contractRef: `Договор пошива № ${supply.sku}`,
        },
      });
      const rolls = supply.rolls.map(([color, lotNumber, documented, actual]) => ({
        id: randomUUID(), tenantId, clientId, m15ReceiptId, color, lotNumber,
        materialName: supply.material, unit: supply.unit, widthCm: new Decimal(supply.width),
        qtyDoc: new Decimal(documented), qtyFact: new Decimal(actual), qtyRemaining: new Decimal(actual),
      }));
      await tx.fabricRoll.createMany({ data: rolls });
      await tx.fabricMovement.createMany({
        data: rolls.map(roll => ({
          tenantId, fabricRollId: roll.id, movementType: "RECEIPT", qty: roll.qtyFact, createdById: technologistId,
        })),
      });
    }
  });

  const shop = await db.tenant.findFirstOrThrow({ select: { terminalCode: true } });
  console.log("Создано ООО ШвейМастер. Код цеха", shop.terminalCode, "Сохраните доступы, они выводятся один раз.");
  for (const { person, secret } of access) {
    console.log("email" in person ? `${person.email} — пароль ${secret}` : `${person.fullName} — ПИН ${secret}`);
  }
}

try {
  await seed();
} finally {
  await getSystemPrisma().$disconnect();
}
