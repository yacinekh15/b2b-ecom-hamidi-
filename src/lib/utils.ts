import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge our custom color tokens, otherwise it may treat
// "text-ink" as a font size and drop it when merged with "text-lg".
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [
        "page",
        "surface",
        "line",
        "line-strong",
        "ink",
        "muted",
        "primary",
        "primary-hover",
        "primary-tint",
        "primary-tint-2",
        "primary-border",
        "badge",
        "adminbar",
        "focus",
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
