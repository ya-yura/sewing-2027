import { audiences, type Audience } from "@/lib/guide";
import { manual } from "@/lib/guide-pdf";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(audiences).map(edition => ({ edition }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ edition: string }> }) {
  const { edition } = await params;
  if (!Object.hasOwn(audiences, edition)) return new Response(null, { status: 404 });
  return new Response(Buffer.from(await manual(edition as Audience)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="ShveyPotok-' + edition + '.pdf"',
    },
  });
}
