import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dark" | "success";
export type ButtonSize = "sm" | "md" | "lg" | "xl";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white border-2 border-primary hover:bg-primary-hover hover:border-primary-hover",
  secondary: "bg-surface text-ink border-2 border-line hover:bg-gray-50",
  ghost: "bg-transparent text-gray-700 border-2 border-transparent underline underline-offset-2 hover:text-ink",
  danger: "bg-surface text-red-800 border-2 border-red-300 hover:bg-red-50",
  dark: "bg-transparent text-white border-2 border-gray-600 hover:bg-white/10",
  success: "bg-green-800 text-white border-2 border-green-800 hover:bg-green-900",
};

// Heights from the designs: 44 (compact), 48, 52, 60 (main action)
const sizes: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3.5 text-[16px]",
  md: "min-h-12 px-4",
  lg: "min-h-[52px] px-5",
  xl: "min-h-[60px] px-7 text-[20px] rounded-xl",
};

export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold no-underline transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-55",
    variants[variant],
    sizes[size],
    className,
  );
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows "…" and disables the button while the server works. */
  pending?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", pending, disabled, className, children, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={buttonClasses(variant, size, className)}
      {...props}
    >
      {children}
      {pending ? <span aria-hidden="true">…</span> : null}
    </button>
  );
});
