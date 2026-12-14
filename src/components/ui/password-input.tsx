"use client";

import { useState, type InputHTMLAttributes } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Password field with a worded "Afficher / Masquer" button. */
export function PasswordInput({
  className,
  shown,
  onShownChange,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { shown?: boolean; onShownChange?: (v: boolean) => void }) {
  const t = useTranslations("login");
  const [own, setOwn] = useState(false);
  const visible = shown ?? own;
  const toggle = () => (onShownChange ? onShownChange(!visible) : setOwn(!visible));
  return (
    <div
      className={cn(
        "flex overflow-hidden rounded-[10px] border-2 border-line-strong bg-surface focus-within:border-primary",
        className,
      )}
    >
      <input
        {...props}
        type={visible ? "text" : "password"}
        className="h-[52px] min-w-0 flex-1 border-0 bg-transparent px-4 text-[19px] focus-visible:outline-offset-[-3px]"
      />
      <button
        type="button"
        onClick={toggle}
        aria-pressed={visible}
        className="border-s-2 border-line bg-gray-100 px-4 font-semibold text-primary"
      >
        {visible ? t("hide") : t("show")}
      </button>
    </div>
  );
}
