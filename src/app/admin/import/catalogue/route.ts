import Papa from "papaparse";
import { NextResponse } from "next/server";
import { checkPermission } from "@/lib/auth";
import { catalogueRows } from "@/lib/admin-products";
import { algiersToday } from "@/lib/delivery";
import { CSV_COLUMNS } from "@/lib/import-format";

/**
 * "Télécharger le catalogue actuel": the whole catalogue in the import
 * format (";" separator, UTF-8 with BOM so Excel keeps the Arabic).
 * Base prices are included, so products.manage is required.
 */
export async function GET(request: Request) {
  const auth = await checkPermission("products.manage");
  if (!auth.ok) {
    const to = auth.error === "auth" ? "/connexion?suivant=/admin/import" : "/acces-refuse";
    return NextResponse.redirect(new URL(to, request.url));
  }
  const csv = Papa.unparse(
    { fields: [...CSV_COLUMNS], data: await catalogueRows() },
    { delimiter: ";", newline: "\r\n" },
  );
  return new NextResponse("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="catalogue_${algiersToday()}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
