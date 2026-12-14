import { requireViewer } from "@/lib/auth";
import { Placeholder } from "@/components/placeholder";

export default async function CartPage() {
  await requireViewer("/commande");
  return <Placeholder title="Ma commande" />;
}
