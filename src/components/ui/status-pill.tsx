import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export type OrderStatus = "pending" | "confirmed" | "preparing" | "ready" | "delivered" | "cancelled";

export const statusColors: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  confirmed: "bg-blue-100 text-blue-900",
  preparing: "bg-blue-100 text-blue-900",
  ready: "bg-indigo-100 text-indigo-800",
  delivered: "bg-green-100 text-green-800",
  cancelled: "bg-gray-200 text-gray-700",
};

export function StatusPill({ status, className }: { status: OrderStatus; className?: string }) {
  const t = useTranslations("status");
  return (
    <span
      className={cn("inline-block rounded-xl px-2.5 py-0.5 text-[14px] font-bold", statusColors[status], className)}
    >
      {t(status)}
    </span>
  );
}
