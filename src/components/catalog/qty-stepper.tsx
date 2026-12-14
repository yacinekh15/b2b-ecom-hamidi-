"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * Quantity box with − and +. Only the input is in the Tab order; Tab and
 * Enter jump to the next quantity box of the list (data-qty), Shift+Tab
 * to the previous one. Focusing the box selects its content.
 */
export function QtyStepper({
  value,
  onChange,
  label,
  size = "md",
  active,
  id,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  size?: "md" | "lg";
  active?: boolean;
  id?: string;
}) {
  const t = useTranslations("catalog");
  const big = size === "lg";
  const btn = cn(
    "flex-none bg-gray-100 text-ink hover:bg-gray-200 select-none",
    big ? "h-[60px] w-[60px] text-[28px]" : "h-[52px] w-12 text-[24px]",
  );

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      onChange(value + 1);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      onChange(Math.max(0, value - 1));
      return;
    }
    if (e.key !== "Tab" && e.key !== "Enter") return;
    const all = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-qty]")).filter(
      (el) => el.offsetParent !== null,
    );
    const i = all.indexOf(e.currentTarget);
    const next = all[e.shiftKey ? i - 1 : i + 1];
    if (next) {
      e.preventDefault();
      next.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
    }
  }

  return (
    <div
      className={cn(
        "flex w-fit overflow-hidden border-2 bg-surface",
        big ? "rounded-xl" : "rounded-[10px]",
        active ? "border-primary" : "border-line-strong",
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("decrease")}
        className={btn}
        onClick={() => onChange(Math.max(0, value - 1))}
      >
        −
      </button>
      <input
        id={id}
        data-qty=""
        aria-label={label}
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="next"
        value={value > 0 ? String(value) : ""}
        placeholder="0"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onChange(parseInt(e.target.value.replace(/\D/g, ""), 10) || 0)}
        onKeyDown={onKeyDown}
        className={cn(
          "min-w-0 border-0 bg-transparent text-center font-bold text-ink placeholder:text-gray-400 focus-visible:outline-offset-[-3px]",
          big ? "w-20 text-[24px]" : "w-[60px] text-[20px]",
        )}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("increase")}
        className={btn}
        onClick={() => onChange(Math.min(9999, value + 1))}
      >
        +
      </button>
    </div>
  );
}
