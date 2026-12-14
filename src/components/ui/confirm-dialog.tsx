"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button, type ButtonVariant } from "./button";

/**
 * A simple "are you sure?" dialog with worded buttons (no icons only).
 * Usage:
 *   <ConfirmDialog trigger={(open) => <Button onClick={open}>Annuler la commande</Button>}
 *     title="Annuler la commande CMD-000124 ?" confirmLabel="Oui, annuler"
 *     onConfirm={async () => { ...; return errorMessage | undefined }} />
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  cancelLabel,
  confirmVariant = "danger",
  onConfirm,
}: {
  trigger: (open: () => void) => ReactNode;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  confirmVariant?: ButtonVariant;
  /** Return an error message to keep the dialog open and show it. */
  onConfirm: () => Promise<string | void | undefined> | string | void | undefined;
}) {
  const t = useTranslations("common");
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const err = await onConfirm();
      if (err) setError(err);
      else setOpen(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {trigger(() => {
        setError(null);
        setOpen(true);
      })}
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        className="m-auto w-[min(520px,calc(100vw-32px))] rounded-2xl border border-line bg-surface p-0 text-ink"
      >
        <div className="flex flex-col gap-4 p-6">
          <h2 className="m-0 text-[22px] leading-tight font-bold">{title}</h2>
          {description ? <div className="text-gray-700">{description}</div> : null}
          {error ? (
            <p role="alert" className="m-0 rounded-[10px] bg-red-50 px-3.5 py-2.5 font-semibold text-red-800">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button variant="secondary" size="lg" onClick={() => setOpen(false)} disabled={pending}>
              {cancelLabel ?? t("no")}
            </Button>
            <Button variant={confirmVariant} size="lg" onClick={confirm} pending={pending} autoFocus>
              {confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
