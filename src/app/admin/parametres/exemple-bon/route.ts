import { NextResponse } from "next/server";
import { checkPermission } from "@/lib/auth";
import { renderSampleReceipt } from "@/lib/pdf/order-receipt";

/** "Voir un exemple de bon de commande": current company details and logo on sample lines. */
export async function GET(request: Request) {
  const auth = await checkPermission("settings.manage");
  if (!auth.ok) {
    const to = auth.error === "auth" ? "/connexion?suivant=/admin/parametres" : "/acces-refuse";
    return NextResponse.redirect(new URL(to, request.url));
  }
  const buffer = await renderSampleReceipt();
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="exemple_bon_de_commande.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
