"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Algerian numbers "0661 22 33 44" → "213661223344" for wa.me; null if it does not look like a phone. */
export function whatsappNumber(phone: string) {
  const d = phone.replace(/\D/g, "");
  if (/^0[5-7]\d{8}$/.test(d)) return `213${d.slice(1)}`;
  if (/^213[5-7]\d{8}$/.test(d)) return d;
  if (/^00\d{8,15}$/.test(d)) return d.slice(2);
  return null;
}

/**
 * Green card shown once after creating an account or resetting a password:
 * username + temporary password, "Copier les identifiants", "Envoyer par WhatsApp".
 */
export function CredentialsCard({
  title,
  username,
  password,
  phone,
}: {
  title: string;
  username: string;
  password: string;
  phone: string | null;
}) {
  const t = useTranslations("adminUsers.credentials");
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const message = () => t("message", { site: window.location.origin, username, password });
  const wa = phone ? whatsappNumber(phone) : null;

  return (
    <div
      role="status"
      data-testid="credentials"
      className="flex flex-col gap-3 rounded-[14px] border-2 border-green-300 bg-[#F0FDF4] p-5"
    >
      <strong className="text-[20px] text-green-900">{title}</strong>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-[10px] border border-green-200 bg-surface px-4 py-3">
          <div className="text-[14px] text-muted">{t("username")}</div>
          <div className="font-mono text-[22px] font-bold break-all" dir="ltr" data-testid="cred-username">
            {username}
          </div>
        </div>
        <div className="rounded-[10px] border border-green-200 bg-surface px-4 py-3">
          <div className="text-[14px] text-muted">{t("password")}</div>
          <div className="font-mono text-[22px] font-bold break-all" dir="ltr" data-testid="cred-password">
            {password}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="success"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(message());
              setCopied("ok");
            } catch {
              setCopied("fail");
            }
          }}
        >
          {t("copy")}
        </Button>
        <a
          href={`https://wa.me/${wa ?? ""}?text=${encodeURIComponent(typeof window === "undefined" ? "" : message())}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center rounded-[10px] border-2 border-green-800 bg-surface px-4 font-semibold text-green-900 no-underline hover:bg-green-50"
        >
          {t("whatsapp")}
        </a>
      </div>
      {copied ? (
        <p className="m-0 font-semibold text-green-900">{copied === "ok" ? t("copied") : t("copyFailed")}</p>
      ) : null}
      <p className="m-0 text-[15px] text-green-900">{t("once")}</p>
    </div>
  );
}
