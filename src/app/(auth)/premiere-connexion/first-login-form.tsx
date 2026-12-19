"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { changeFirstPassword, type FirstLoginState } from "./actions";
import { passwordChecks } from "./rules";

export function Rule({
  ok,
  label,
  okText,
  missingText,
}: {
  ok: boolean;
  label: string;
  okText: string;
  missingText: string;
}) {
  return (
    <li className={`flex items-center gap-2.5 ${ok ? "text-green-900" : "text-gray-700"}`}>
      {ok ? (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#166534"
          strokeWidth="2.6"
          aria-hidden="true"
        >
          <path d="M5 12.5l4 4L19 7" />
        </svg>
      ) : (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#6B7280"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8" />
        </svg>
      )}
      <span>
        {label}
        <span className="sr-only"> : {ok ? okText : missingText}</span>
      </span>
    </li>
  );
}

export function FirstLoginForm({ name, next, note }: { name: string; next: string | null; note: React.ReactNode }) {
  const t = useTranslations("firstLogin");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState<FirstLoginState, FormData>(changeFirstPassword, {});
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [shown, setShown] = useState(false);
  const c = passwordChecks(p1, p2);
  const allOk = c.length && c.digit && c.same;
  const error = !state.error ? null : state.error === "generic" ? tc("errorGeneric") : t(`errors.${state.error}`);

  return (
    <form
      action={action}
      className="flex w-full max-w-[500px] flex-col gap-5 self-start rounded-2xl border border-line bg-surface p-6 sm:p-8"
    >
      <div>
        <h1 className="m-0 text-[28px] leading-tight font-bold">{t("welcome", { name })}</h1>
        <p className="mt-2 mb-0 text-gray-700">{t("intro")}</p>
      </div>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <div className="flex flex-col gap-2">
        <label htmlFor="p1" className="font-semibold">
          {t("new")}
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
          {t("repeat")}
        </label>
        <input
          id="p2"
          name="password2"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          dir="ltr"
          value={p2}
          onChange={(e) => setP2(e.target.value)}
          className="h-14 rounded-[10px] border-2 border-line-strong bg-surface px-4 text-[19px]"
        />
      </div>
      <ul
        id="pw-rules"
        aria-label={t("rules")}
        aria-live="polite"
        className="m-0 flex list-none flex-col gap-1.5 rounded-[10px] bg-gray-50 px-4 py-3.5"
      >
        <Rule ok={c.length} label={t("ruleLength")} okText={t("ok")} missingText={t("missing")} />
        <Rule ok={c.digit} label={t("ruleDigit")} okText={t("ok")} missingText={t("missing")} />
        <Rule ok={c.same} label={t("ruleSame")} okText={t("ok")} missingText={t("missing")} />
      </ul>
      {error ? (
        <p
          role="alert"
          className="m-0 rounded-[10px] border border-red-300 bg-red-50 px-4 py-3 font-semibold text-red-800"
        >
          {error}
        </p>
      ) : null}
      <Button type="submit" size="xl" pending={pending} disabled={!allOk}>
        {t("submit")}
      </Button>
      <p className="m-0 text-[16px] text-muted">{note}</p>
    </form>
  );
}
