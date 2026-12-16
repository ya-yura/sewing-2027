import { z } from "zod";
import { company } from "@/lib/auth/accounts";
import { checkOwner, endpoint } from "@/lib/auth/http";

export const POST = endpoint(async request => {
  const { db, session } = await checkOwner();
  const data = company.extend({ hideContractPrice: z.boolean() }).strict().parse(await request.json());
  await db.tenant.update({ where: { id: session.tenantId }, data: {
    ...data, legalAddress: data.legalAddress || null, kpp: data.kpp || null,
  } });
});
