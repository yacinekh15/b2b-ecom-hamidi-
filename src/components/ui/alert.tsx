import { cn } from "@/lib/utils";

type Tone = "error" | "warning" | "success" | "info";

const tones: Record<Tone, string> = {
  error: "bg-red-50 text-red-800 border-red-300",
  warning: "bg-amber-100 text-amber-800 border-amber-200",
  success: "bg-green-100 text-green-900 border-green-300",
  info: "bg-primary-tint-2 text-ink border-primary-border",
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-xl border px-4 py-3", tones[tone], className)}
    >
      {title ? <strong className="block">{title}</strong> : null}
      {children}
    </div>
  );
}
