import { AccessError, checkOwner, endpoint } from "@/lib/auth/http";
import { badgeSheet } from "@/lib/badges";
import { staff } from "@/lib/auth/rbac";

export const GET = endpoint(async () => {
  const { db, shop } = await checkOwner();
  const people = await db.user.findMany({
    where: { ...staff, isActive: true, badgeToken: { not: null } },
    select: { fullName: true, employeeNumber: true, role: true, badgeToken: true },
    orderBy: { fullName: "asc" },
  });
  if (!people.length) throw new AccessError("Нет активных сотрудников с бейджами.", 404);
  return new Response(new Uint8Array(await badgeSheet(shop, people)), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="badges.pdf"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
});
