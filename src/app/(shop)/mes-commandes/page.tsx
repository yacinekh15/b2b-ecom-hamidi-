import { requireViewer } from "@/lib/auth";
import { Placeholder } from "@/components/placeholder";

export default async function MyOrdersPage() {
  await requireViewer("/mes-commandes");
  return <Placeholder title="Mes commandes" />;
}
