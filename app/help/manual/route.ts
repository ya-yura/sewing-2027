import { manual } from "@/lib/guide-pdf";

export const dynamic = "force-static";

export async function GET() {
  return new Response(Buffer.from(await manual()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="ShveyPotok-1.0.pdf"',
    },
  });
}
