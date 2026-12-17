import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { envSchema } from "./env";

const globalDb = globalThis as typeof globalThis & { prisma?: PrismaClient };

// Общий пул. Для работы с данными цеха используйте только getTenantPrisma.
export function getSystemPrisma() {
  return globalDb.prisma ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: envSchema.shape.DATABASE_URL.parse(process.env.DATABASE_URL),
    }),
  });
}

type Fields = Record<string, unknown>;
export type TenantDb = ReturnType<typeof getTenantPrisma>;
export type Transaction = Parameters<Parameters<TenantDb["$transaction"]>[0]>[0];

function scopedWhere(where: Fields = {}, scope: Fields) {
  // Уникальный ключ должен остаться на верхнем уровне даже у findUnique и upsert.
  const { AND, ...filters } = where;
  const conditions = AND === undefined ? [] : Array.isArray(AND) ? AND : [AND];
  return { ...filters, AND: [...conditions, scope] };
}

function scopedData(model: Prisma.ModelName, data: Fields, scope: Fields, create: boolean) {
  // Вложенные записи не проходят через расширение повторно. Связи задаём
  // скалярными ключами, принадлежность которых проверяет PostgreSQL.
  const fields = Prisma[`${model}ScalarFieldEnum`];
  for (const key of Object.keys(data)) {
    if (!Object.hasOwn(fields, key)) {
      throw new Error("Вложенная запись запрещена. Передайте идентификатор связи.");
    }
    if (!create && Object.hasOwn(scope, key)) {
      throw new Error("Изменять идентификатор цеха запрещено.");
    }
  }
  return create ? { ...data, ...scope } : data;
}

function lockSql(tenantId: string, orderId: string, gtin: string, count: number) {
  return Prisma.sql`SELECT id, kiz_ci, kiz_full_raw FROM kiz_pool
    WHERE tenant_id = ${tenantId}::uuid AND order_id = ${orderId}::uuid
      AND gtin14 = ${gtin} AND status = 'FREE'
    ORDER BY id ASC LIMIT ${count} FOR UPDATE SKIP LOCKED`;
}

export function lockFreeCodes(tx: Transaction, tenantId: string, orderId: string, gtin: string, count: number) {
  return tx.$queryRaw<{ id: string; kiz_ci: string; kiz_full_raw: string }[]>(lockSql(tenantId, orderId, gtin, count));
}

/** В приложении tenantId поступает только из проверенной серверной сессии. */
export function getTenantPrisma(tenantId: string) {
  if (typeof tenantId !== "string" || !tenantId.trim()) {
    throw new Error("Не указан идентификатор цеха.");
  }

  return getSystemPrisma().$extends({
    name: "tenant",
    query: {
      $allOperations({ model, operation, args, query }) {
        // Разрешаем только один шаблон, пересобирая SQL с цехом из сессии.
        if (operation === "$queryRaw" && args instanceof Prisma.Sql) {
          const [scope, orderId, gtin, count] = args.values;
          if (scope === tenantId && typeof orderId === "string" && typeof gtin === "string" &&
            typeof count === "number" && Number.isSafeInteger(count) && count > 0) {
            const safe = lockSql(tenantId, orderId, gtin, count);
            if (args.text === safe.text) return query(safe);
          }
        }
        if (!model || !Object.hasOwn(Prisma.ModelName, model)) {
          throw new Error("Прямые SQL-запросы в контексте цеха запрещены.");
        }
        const name = model as Prisma.ModelName;
        const scope = name === "Tenant" ? { id: tenantId } : { tenantId };
        const input: {
          where?: Fields;
          data: Fields | Fields[];
          create: Fields;
          update: Fields;
        } = args;
        const insert = (row: Fields) => scopedData(name, row, scope, true);
        const update = (row: Fields) => scopedData(name, row, scope, false);

        switch (operation) {
          case "create":
          case "createMany":
          case "createManyAndReturn":
            return query({
              ...input,
              data: Array.isArray(input.data) ? input.data.map(insert) : insert(input.data),
            });
          case "upsert":
            return query({
              ...input,
              where: scopedWhere(input.where, scope),
              create: insert(input.create),
              update: update(input.update),
            });
          case "update":
          case "updateMany":
          case "updateManyAndReturn":
            return query({
              ...input,
              where: scopedWhere(input.where, scope),
              data: update(input.data as Fields),
            });
          case "findUnique":
          case "findUniqueOrThrow":
          case "findFirst":
          case "findFirstOrThrow":
          case "findMany":
          case "count":
          case "aggregate":
          case "groupBy":
          case "delete":
          case "deleteMany":
            return query({ ...input, where: scopedWhere(input.where, scope) });
          default:
            throw new Error("Операция не разрешена в контексте цеха.");
        }
      },
    },
  });
}
