"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import {
  forgotPasswordAction,
  loginAction,
  resetPasswordAction,
  signupAction,
  type AuthActionState,
} from "@/modules/auth/actions";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

export type AuthMode = "login" | "signup" | "forgot" | "reset";

const authActions = {
  login: loginAction,
  signup: signupAction,
  forgot: forgotPasswordAction,
  reset: resetPasswordAction,
};

const initialState: AuthActionState = { status: "idle" };

const statusMessage: Record<Exclude<AuthActionState["status"], "idle">, string> =
  {
    invalid: "authInvalid",
    failed: "authFailed",
    not_configured: "authenticationNotConfigured",
    check_email: "authCheckEmail",
    email_sent: "authEmailSent",
  };

export function AuthForm({
  locale,
  mode,
  next,
}: Readonly<{
  locale: StorefrontLocale;
  mode: AuthMode;
  next: string;
}>) {
  const translate = useTranslations("Auth");
  const [state, formAction, pending] = useActionState(
    authActions[mode],
    initialState,
  );
  const hasEmail = mode !== "reset";
  const hasPassword = mode === "login" || mode === "signup" || mode === "reset";
  const hasConfirmation = mode === "signup" || mode === "reset";

  return (
    <form action={formAction} className="auth-form">
      <input name="locale" type="hidden" value={locale} />
      <input name="next" type="hidden" value={next} />
      {hasEmail && (
        <div className="text-field">
          <label className="text-field__label" htmlFor={`${mode}-email`}>
            {translate("email")}
          </label>
          <input
            autoComplete="email"
            className="text-field__control"
            id={`${mode}-email`}
            maxLength={320}
            name="email"
            required
            type="email"
          />
        </div>
      )}
      {hasPassword && (
        <div className="text-field">
          <label className="text-field__label" htmlFor={`${mode}-password`}>
            {translate("password")}
          </label>
          <input
            autoComplete={mode === "reset" ? "new-password" : "current-password"}
            className="text-field__control"
            id={`${mode}-password`}
            maxLength={128}
            minLength={8}
            name="password"
            required
            type="password"
          />
        </div>
      )}
      {hasConfirmation && (
        <div className="text-field">
          <label
            className="text-field__label"
            htmlFor={`${mode}-confirm-password`}
          >
            {translate("confirmPassword")}
          </label>
          <input
            autoComplete="new-password"
            className="text-field__control"
            id={`${mode}-confirm-password`}
            maxLength={128}
            minLength={8}
            name="confirm_password"
            required
            type="password"
          />
        </div>
      )}
      <button
        className="ui-button ui-button--primary"
        disabled={pending}
        type="submit"
      >
        {pending ? translate("submitting") : translate(`${mode}Submit`)}
      </button>
      {state.status !== "idle" && (
        <p aria-live="polite" className="auth-form__message" role="status">
          {translate(statusMessage[state.status])}
        </p>
      )}
    </form>
  );
}
