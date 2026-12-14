"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { addProductImages, deleteProductImage, reorderProductImages } from "@/app/actions/admin-products";
import type { EditorImage } from "@/lib/admin-products";
import { PHOTO_TYPES, removeUploaded, uploadProductPhoto } from "@/lib/photo-upload";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * Section "3. Photos". Changes are saved at once (not with the save bar):
 * add (compressed in the browser), reorder (drag, or "Mettre en premier"),
 * delete (with confirmation).
 */
export function PhotoManager({ productId, images }: { productId: number; images: EditorImage[] }) {
  const t = useTranslations("adminProducts.photos");
  const router = useRouter();
  const [order, setOrder] = useState(images);
  const [seen, setSeen] = useState(images);
  if (seen !== images) {
    setSeen(images);
    setOrder(images);
  }
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);

  async function saveOrder(next: EditorImage[]) {
    const before = order;
    setOrder(next);
    setError(null);
    const r = await reorderProductImages(
      productId,
      next.map((i) => i.id),
    );
    if (!r.ok) {
      setOrder(before);
      setError(r.error);
    } else router.refresh();
  }

  async function onFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setError(null);
    const bad = files.filter((f) => !PHOTO_TYPES.includes(f.type));
    if (bad.length) {
      setError(t("notPhoto", { names: bad.map((f) => f.name).join(", ") }));
      return;
    }
    const paths: string[] = [];
    try {
      for (const [n, f] of files.entries()) {
        setBusy(t("uploading", { n: n + 1, total: files.length }));
        paths.push(await uploadProductPhoto(productId, f));
      }
      const r = await addProductImages(
        productId,
        paths.map((path) => ({ path })),
      );
      if (!r.ok) {
        await removeUploaded(paths);
        setError(r.error);
      } else router.refresh();
    } catch (e) {
      console.error(e);
      await removeUploaded(paths).catch(() => {});
      setError(t("uploadFailed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-wrap gap-4 p-0" aria-label={t("listLabel")}>
        {order.map((img, i) => (
          <li
            key={img.id}
            draggable
            onDragStart={() => setDragId(img.id)}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId == null || dragId === img.id) return;
              const from = order.findIndex((x) => x.id === dragId);
              const next = [...order];
              const [moved] = next.splice(from, 1);
              next.splice(i, 0, moved);
              void saveOrder(next);
            }}
            data-photo={i}
            className={cn("flex w-[170px] flex-col gap-2", dragId === img.id && "opacity-50")}
          >
            <div
              className={cn(
                "relative h-[170px] cursor-grab overflow-hidden rounded-xl border-2 bg-gray-100",
                i === 0 ? "border-primary" : "border-line",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt={i === 0 ? t("mainAlt") : t("photoAlt", { n: i + 1 })}
                className="size-full object-cover"
              />
              {i === 0 ? (
                <span className="absolute start-2 top-2 rounded-md bg-primary px-2 py-0.5 text-[14px] font-semibold text-white">
                  {t("main")}
                </span>
              ) : null}
            </div>
            {i > 0 ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => saveOrder([img, ...order.filter((x) => x.id !== img.id)])}
              >
                {t("makeMain")}
              </Button>
            ) : null}
            <ConfirmDialog
              trigger={(open) => (
                <Button type="button" variant="danger" size="sm" onClick={open}>
                  {t("delete")}
                </Button>
              )}
              title={t("deleteTitle")}
              description={i === 0 ? t("deleteMainDesc") : t("deleteDesc")}
              confirmLabel={t("deleteYes")}
              cancelLabel={t("deleteNo")}
              onConfirm={async () => {
                const r = await deleteProductImage(img.id);
                if (!r.ok) return r.error;
                setOrder((o) => o.filter((x) => x.id !== img.id));
                router.refresh();
              }}
            />
          </li>
        ))}
        <li className="w-[170px]">
          <label
            className={cn(
              "flex h-[170px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-primary bg-primary-tint px-3 text-center font-semibold text-primary",
              "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[#F59E0B]",
              busy && "pointer-events-none opacity-60",
            )}
          >
            <span aria-hidden className="text-[30px] leading-none">
              +
            </span>
            {t("add")}
            <input
              type="file"
              accept={PHOTO_TYPES.join(",")}
              multiple
              className="sr-only"
              disabled={!!busy}
              onChange={(e) => {
                void onFiles(e.currentTarget.files);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </li>
      </ul>
      <p className="m-0 text-[15px] text-muted">{t("hint")}</p>
      {busy ? (
        <p role="status" className="m-0 font-semibold text-primary">
          {busy}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 rounded-[10px] border border-red-300 bg-[#FEF2F2] px-4 py-3 text-[#991B1B]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
