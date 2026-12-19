import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// Pages that need a logged-in user. Role, permission, "inactive" and
// "must change password" checks happen on the server in each layout,
// page and action (the proxy only knows whether someone is logged in).
const PROTECTED = ["/commande", "/mes-commandes", "/bon-de-commande", "/admin", "/premiere-connexion", "/mon-compte"];

export async function proxy(request: NextRequest) {
  const { response, userId } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  const needsLogin = PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (needsLogin && !userId) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    url.searchParams.set("suivant", pathname + search);
    const redirect = NextResponse.redirect(url);
    // keep any refreshed/cleared auth cookies
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except static files and images
    "/((?!_next/static|_next/image|favicon.ico|modele_import_produits.csv|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
