import { cn } from "@/lib/utils";

export function PhotoIcon({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="M21 17l-5-5-9 8" />
    </svg>
  );
}

/** Square thumbnail (list rows, suggestions); grey box when no photo. */
export function ProductThumb({
  src,
  alt,
  size = 64,
  className,
}: {
  src?: string;
  alt: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative flex flex-none items-center justify-center overflow-hidden rounded-lg bg-gray-200 text-gray-500",
        className,
      )}
      style={{ width: size, height: size }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- thumbnail from R2, already 320 px
        <img src={src} alt={alt} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      ) : (
        <PhotoIcon />
      )}
    </span>
  );
}
