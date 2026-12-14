import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// GET: used when the server finds an inactive account (redirect target).
// POST: the "Déconnexion" buttons.
async function signOut(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const url = new URL("/connexion", request.url);
  const reason = request.nextUrl.searchParams.get("raison");
  if (reason === "inactif") url.searchParams.set("raison", "inactif");
  return NextResponse.redirect(url, { status: 303 });
}

export const GET = signOut;
export const POST = signOut;
