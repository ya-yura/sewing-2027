import { z } from "zod";
import { checkAccess, endpoint, privateJson } from "@/lib/auth/http";

export const GET = endpoint(async request => {
  const { db } = await checkAccess("payroll");
  const search = z.string().trim().min(1).max(110).parse(new URL(request.url).searchParams.get("q"));
  const rows = await db.bundle.findMany({
    where: { bundleCode: { contains: search, mode: "insensitive" } },
    select: { id: true, bundleCode: true, color: true, size: true },
    orderBy: { bundleCode: "asc" }, take: 30,
  });
  return privateJson(rows.map(row => ({ id: row.id, name: [row.bundleCode, row.color, row.size].join(" · ") })));
});
