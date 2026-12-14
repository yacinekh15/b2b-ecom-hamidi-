import { redirect } from "next/navigation";
import { can, requireViewer } from "@/lib/auth";

export default async function AdminHome() {
  const viewer = await requireViewer("/admin");
  if (can(viewer, "reports.view")) redirect("/admin/tableau-de-bord");
  if (can(viewer, "orders.manage")) redirect("/admin/commandes");
  if (can(viewer, "products.manage")) redirect("/admin/produits");
  redirect("/admin/clients");
}
