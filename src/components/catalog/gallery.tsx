"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { PhotoIcon } from "./product-thumb";

/** Large photo + up to 4 thumbnails to switch. */
export function Gallery({
  images,
  thumbs,
  name,
  large,
}: {
  images: string[];
  thumbs: string[];
  name: string;
  large?: boolean;
}) {
  const t = useTranslations("catalog");
  const [i, setI] = useState(0);
  const current = images[i];
  return (
    <div className="flex flex-col gap-2.5">
      <div
        className={cn(
          "relative flex aspect-[4/3] flex-col items-center justify-center gap-1.5 overflow-hidden bg-gray-200 text-gray-700",
          large ? "rounded-[14px]" : "rounded-xl",
        )}
      >
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element -- already resized (R2), no optimization quota spent
          <img
            src={current}
            alt={t("photoOf", { name })}
            loading={large ? "eager" : "lazy"}
            decoding="async"
            className="absolute inset-0 size-full object-contain"
          />
        ) : (
          <>
            <PhotoIcon size={44} />
            <span>{t("noPhoto")}</span>
          </>
        )}
      </div>
      {images.length > 1 ? (
        <div className={cn("grid grid-cols-4", large ? "gap-3" : "gap-2")}>
          {images.slice(0, 8).map((src, n) => (
            <button
              key={src}
              type="button"
              aria-label={t("photo", { n: n + 1 })}
              aria-pressed={n === i}
              onClick={() => setI(n)}
              className={cn(
                "relative aspect-square overflow-hidden rounded-lg bg-gray-200",
                n === i ? "border-[3px] border-primary" : "border-2 border-line",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail from R2 */}
              <img
                src={thumbs[n] ?? src}
                alt=""
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
