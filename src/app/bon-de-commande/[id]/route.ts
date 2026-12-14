import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { renderOrderReceipt } from "@/lib/pdf/order-receipt";

/**
 * GET /bon-de-commande/:id → the order's bon de commande as a PDF download.
 * ?apercu=1 opens it in the browser instead (staff "Imprimer le bon").
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/bon-de-commande/[id]">) {
  const { id } = await ctx.params;
  const viewer = await getViewer();
  const back = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);
  if (!viewer) return back(`/connexion?suivant=${encodeURIComponent(`/bon-de-commande/${id}`)}`);
  if (!viewer.isActive) return back("/deconnexion?raison=inactif");
  if (viewer.mustChangePassword) return back("/premiere-connexion");

  const result = /^\d{1,12}$/.test(id) ? await renderOrderReceipt(viewer, Number(id)) : null;
  if (!result) return new NextResponse("Commande introuvable.", { status: 404 });

  return new NextResponse(new Uint8Array(result.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${request.nextUrl.searchParams.get("apercu") === "1" ? "inline" : "attachment"}; filename="bon-de-commande-${result.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
