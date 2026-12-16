import { z } from "zod";
import { AccessError, checkAccess, endpoint } from "@/lib/auth/http";
import { compareBundleCodes, snapshotSchema } from "@/lib/order-input";
import { routeSheets } from "@/lib/route-sheets";

const query = z.strictObject({
  orderId: z.uuid(), format: z.enum(["a4", "thermal"]), bundleId: z.uuid().optional(), cutBatchId: z.uuid().optional(),
});

export const GET = endpoint(async request => {
  const { db } = await checkAccess("orders");
  const { orderId, format, bundleId, cutBatchId } = query.parse(Object.fromEntries(new URL(request.url).searchParams));
  const order = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      orderNumber: true, techSnapshotJson: true,
      bundles: {
        where: { id: bundleId, cutBatchId, qtyCurrent: { gt: 0 }, status: { notIn: ["SPLIT", "WRITTEN_OFF"] } },
        select: { bundleCode: true, color: true, size: true, qtyCurrent: true, qrToken: true },
      },
    },
  });
  if (!order.bundles.length) throw new AccessError("Нет действующих пачек для печати.", 404);
  const { modelName, operations } = snapshotSchema.parse(order.techSnapshotJson);
  const cards = order.bundles.sort(compareBundleCodes);
  const bytes = await routeSheets(format, { orderNumber: order.orderNumber, modelName, operations }, cards);
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="routes-' + format + '.pdf"',
    "Cache-Control": "private, no-store",
  } });
});
