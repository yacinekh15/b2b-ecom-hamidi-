"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createUserAccount } from "@/app/actions/admin-users";
import { Button } from "@/components/ui/button";
import { CredentialsCard } from "./credentials-card";

/** "Épicerie Amine" → "epicerie.amine" (only a suggestion; Arabic-only names give nothing). */
export function suggestUsername(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 32)
    .replace(/\.+$/, "");
}

const input = "h-12 w-full rounded-[10px] border-2 border-line-strong bg-surface px-3.5";

/** "+ Nouveau client" / "+ Nouvel employé": form, then the credentials card (shown once). */
export function NewAccount({ role }: { role: "client" | "worker" }) {
  const t = useTranslations("adminUsers.new");
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ company_name: "", full_name: "", phone: "", address: "", username: "" });
  const [touchedUser, setTouchedUser] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ name: string; username: string; password: string; phone: string } | null>(
    null,
  );

  const set = (k: keyof typeof f, v: string) =>
    setF((x) => {
      const next = { ...x, [k]: v };
      const base = role === "client" ? next.company_name || next.full_name : next.full_name;
      if (!touchedUser && k !== "username") next.username = suggestUsername(base);
      return next;
    });

  async function submit() {
    setPending(true);
    setError(null);
    const r = await createUserAccount({ role, ...f });
    setPending(false);
    if (!r.ok) return setError(r.error);
    setCreated({
      name: (role === "client" ? f.company_name || f.full_name : f.full_name) || r.username,
      username: r.username,
      password: r.password,
      phone: f.phone,
    });
    setF({ company_name: "", full_name: "", phone: "", address: "", username: "" });
    setTouchedUser(false);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      {!open ? (
        <Button type="button" size="lg" onClick={() => setOpen(true)} className="self-start">
          {role === "client" ? t("client") : t("worker")}
        </Button>
      ) : null}

      {created ? (
        <CredentialsCard
          title={t("created", { name: created.name })}
          username={created.username}
          password={created.password}
          phone={created.phone || null}
        />
      ) : null}

      {open ? (
        <form
          className="flex flex-col gap-4 rounded-[14px] border-2 border-primary bg-surface p-5 md:p-6"
          aria-labelledby={`${uid}-t`}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h2 id={`${uid}-t`} className="m-0 text-[22px] font-bold">
            {role === "client" ? t("clientTitle") : t("workerTitle")}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {role === "client" ? (
              <Field id={`${uid}-c`} label={t("company")}>
                <input
                  id={`${uid}-c`}
                  value={f.company_name}
                  onChange={(e) => set("company_name", e.target.value)}
                  className={input}
                  maxLength={120}
                  autoFocus
                />
              </Field>
            ) : null}
            <Field id={`${uid}-n`} label={role === "client" ? t("contact") : t("fullName")}>
              <input
                id={`${uid}-n`}
                value={f.full_name}
                onChange={(e) => set("full_name", e.target.value)}
                className={input}
                maxLength={120}
                autoFocus={role === "worker"}
              />
            </Field>
            <Field id={`${uid}-p`} label={t("phone")}>
              <input
                id={`${uid}-p`}
                value={f.phone}
                onChange={(e) => set("phone", e.target.value)}
                className={input}
                inputMode="tel"
                dir="ltr"
                maxLength={30}
              />
            </Field>
            <Field id={`${uid}-u`} label={t("username")} hint={t("usernameHint")}>
              <input
                id={`${uid}-u`}
                value={f.username}
                onChange={(e) => {
                  setTouchedUser(true);
                  set("username", e.target.value.toLowerCase());
                }}
                className={`${input} font-mono`}
                dir="ltr"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                maxLength={32}
                required
              />
            </Field>
            {role === "client" ? (
              <Field id={`${uid}-a`} label={t("address")} className="md:col-span-2">
                <textarea
                  id={`${uid}-a`}
                  value={f.address}
                  onChange={(e) => set("address", e.target.value)}
                  className={`${input} h-auto min-h-[80px] py-3`}
                  maxLength={400}
                />
              </Field>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="m-0 rounded-[10px] border border-red-300 bg-[#FEF2F2] px-4 py-3 text-[#991B1B]">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="lg" pending={pending}>
              {t("submit")}
            </Button>
            <Button type="button" variant="secondary" size="lg" onClick={() => setOpen(false)} disabled={pending}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : null}
    </>
  );
}

function Field({
  id,
  label,
  hint,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children}
      {hint ? <span className="text-[14px] text-muted">{hint}</span> : null}
    </div>
  );
}
