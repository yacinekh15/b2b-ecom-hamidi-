"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { login, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string | null }) {
  const t = useTranslations("login");
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const error =
    state.error === "rate"
      ? t("errors.rate", { minutes: state.retryInMin ?? 15 })
      : state.error
        ? t(`errors.${state.error}`)
        : null;

  return (
    <form
      action={action}
      className="flex flex-col gap-[22px] rounded-2xl border border-line bg-surface p-6 sm:p-8"
      noValidate
    >
      <div>
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <p className="mt-2 mb-0 text-muted">{t("intro")}</p>
      </div>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <div className="flex flex-col gap-2">
        <label htmlFor="username" className="font-semibold">
          {t("username")}
        </label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          dir="ltr"
          required
          defaultValue={state.username}
          placeholder={t("usernamePlaceholder")}
          aria-invalid={state.error === "invalid" || state.error === "required" ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
          className="h-14 rounded-[10px] border-2 border-line-strong bg-surface px-4 text-start text-[19px] aria-[invalid=true]:border-red-800"
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="password" className="font-semibold">
          {t("password")}
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
          dir="ltr"
          aria-describedby={error ? "login-error" : undefined}
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" name="remember" defaultChecked className="size-6 accent-primary" />
        {t("remember")}
      </label>
      {error ? (
        <p
          id="login-error"
          role="alert"
          className="m-0 rounded-[10px] border border-red-300 bg-red-50 px-4 py-3 font-semibold text-red-800"
        >
          {error}
        </p>
      ) : null}
      <Button type="submit" size="xl" pending={pending}>
        {t("submit")}
      </Button>
    </form>
  );
}
