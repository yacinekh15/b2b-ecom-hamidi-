"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Rule } from "@/app/(auth)/premiere-connexion/first-login-form";
import { passwordChecks } from "@/app/(auth)/premiere-connexion/rules";
import { changeMyPassword, updateMyProfile, type PasswordState, type ProfileState } from "./actions";

const inputClass = "h-14 w-full rounded-[10px] border-2 border-line-strong bg-surface px-4 text-[19px]";

function Message({ ok, error }: { ok: string | null; error: string | null }) {
  if (error)
    return (
      <p
        role="alert"
        className="m-0 rounded-[10px] border border-red-300 bg-red-50 px-4 py-3 font-semibold text-red-800"
      >
        {error}
      </p>
    );
  if (ok)
    return (
      <p
        role="status"
        className="m-0 rounded-[10px] border border-green-300 bg-green-100 px-4 py-3 font-semibold text-green-900"
      >
        {ok}
      </p>
    );
  return null;
}

export function ProfileForm({
  initial,
}: {
  initial: { fullName: string; phone: string; address: string; lang: "fr" | "ar" };
}) {
  const t = useTranslations("account");
  const tc = useTranslations("common");
  const router = useRouter();
  // Controlled fields: a refused save keeps what was typed
  const [v, setV] = useState(initial);
  const set = (k: keyof typeof initial) => (e: { target: { value: string } }) =>
    setV((old) => ({ ...old, [k]: e.target.value }));
  const [state, action, pending] = useActionState<ProfileState, FormData>(updateMyProfile, {});
  const seen = useRef<number | undefined>(undefined);

  // The language may have changed: reload the page texts once saved
  useEffect(() => {
    if (state.ok && state.at !== seen.current) {
      seen.current = state.at;
      router.refresh();
    }
  }, [state, router]);

  const error = !state.error ? null : state.error === "generic" ? tc("errorGeneric") : t(`errors.${state.error}`);

  return (
    <form action={action} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label htmlFor="fullName" className="font-semibold">
          {t("fullName")}
        </label>
        <input
          id="fullName"
          name="fullName"
          value={v.fullName}
          onChange={set("fullName")}
          maxLength={100}
          autoComplete="name"
          className={inputClass}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="phone" className="font-semibold">
          {t("phone")}
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          dir="ltr"
          value={v.phone}
          onChange={set("phone")}
          maxLength={30}
          autoComplete="tel"
          inputMode="tel"
          className={`${inputClass} num text-start`}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="address" className="font-semibold">
          {t("address")}
        </label>
        <textarea
          id="address"
          name="address"
          value={v.address}
          onChange={set("address")}
          maxLength={300}
          rows={3}
          autoComplete="street-address"
          aria-describedby="address-help"
          className="w-full rounded-[10px] border-2 border-line-strong bg-surface px-4 py-3 text-[19px]"
        />
        <p id="address-help" className="m-0 text-[16px] text-muted">
          {t("addressHelp")}
        </p>
      </div>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 font-semibold">{t("language")}</legend>
        <div className="flex flex-wrap gap-3">
          {(["fr", "ar"] as const).map((l) => (
            <label
              key={l}
              className="flex h-14 cursor-pointer items-center gap-3 rounded-[10px] border-2 border-line-strong bg-surface px-4 has-checked:border-primary has-checked:bg-primary-tint"
            >
              <input
                type="radio"
                name="lang"
                value={l}
                checked={v.lang === l}
                onChange={set("lang")}
                className="size-5"
              />
              <span lang={l} className={l === "ar" ? "font-arabic" : undefined}>
                {l === "ar" ? "العربية" : "Français"}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Message ok={state.ok ? t("saved") : null} error={error} />
      <Button type="submit" size="xl" pending={pending} className="self-start">
        {t("save")}
      </Button>
    </form>
  );
}

export function PasswordForm() {
  const t = useTranslations("account");
  const tf = useTranslations("firstLogin");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState<PasswordState, FormData>(changeMyPassword, {});
  const [current, setCurrent] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [shown, setShown] = useState(false);
  const seen = useRef<number | undefined>(undefined);
  const c = passwordChecks(p1, p2);
  const allOk = current.length > 0 && c.length && c.digit && c.same;

  // Clear the boxes once the password is changed
  useEffect(() => {
    if (state.ok && state.at !== seen.current) {
      seen.current = state.at;
      setCurrent("");
      setP1("");
      setP2("");
    }
  }, [state]);

  const error = !state.error
    ? null
    : state.error === "generic"
      ? tc("errorGeneric")
      : t(`passwordErrors.${state.error}`);

  return (
    <form action={action} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label htmlFor="current" className="font-semibold">
          {t("currentPassword")}
        </label>
        <PasswordInput
          id="current"
          name="current"
          autoComplete="current-password"
          dir="ltr"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="p1" className="font-semibold">
          {tf("new")}
        </label>
        <PasswordInput
          id="p1"
          name="password"
          autoComplete="new-password"
          dir="ltr"
          value={p1}
          onChange={(e) => setP1(e.target.value)}
          shown={shown}
          onShownChange={setShown}
          aria-describedby="pw-rules"
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="p2" className="font-semibold">
          {tf("repeat")}
        </label>
        <input
          id="p2"
          name="password2"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          dir="ltr"
          value={p2}
          onChange={(e) => setP2(e.target.value)}
          className={inputClass}
        />
      </div>
      <ul
        id="pw-rules"
        aria-label={tf("rules")}
        aria-live="polite"
        className="m-0 flex list-none flex-col gap-1.5 rounded-[10px] bg-gray-50 px-4 py-3.5"
      >
        <Rule ok={c.length} label={tf("ruleLength")} okText={tf("ok")} missingText={tf("missing")} />
        <Rule ok={c.digit} label={tf("ruleDigit")} okText={tf("ok")} missingText={tf("missing")} />
        <Rule ok={c.same} label={tf("ruleSame")} okText={tf("ok")} missingText={tf("missing")} />
      </ul>
      <Message ok={state.ok ? t("passwordChanged") : null} error={error} />
      <Button type="submit" size="xl" pending={pending} disabled={!allOk} className="self-start">
        {t("changePassword")}
      </Button>
    </form>
  );
}
