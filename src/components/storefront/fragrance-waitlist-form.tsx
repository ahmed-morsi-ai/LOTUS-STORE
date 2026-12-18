"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import {
  joinFragranceWaitlist,
  type WaitlistActionState,
} from "@/modules/catalog/waitlist-action";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

const initialState: WaitlistActionState = { status: "idle" };

export function FragranceWaitlistForm({
  locale,
}: Readonly<{ locale: StorefrontLocale }>) {
  const translate = useTranslations("Storefront");
  const [state, formAction, pending] = useActionState(
    joinFragranceWaitlist,
    initialState,
  );
  const message =
    state.status === "success"
      ? translate("waitlistSuccess")
      : state.status === "invalid"
        ? translate("waitlistValidationError")
        : state.status === "error"
          ? translate("waitlistError")
          : null;

  return (
    <form action={formAction} className="waitlist-form">
      <input name="locale" type="hidden" value={locale} />
      <div className="text-field">
        <label className="text-field__label" htmlFor="fragrance-waitlist-email">
          {translate("waitlistEmailLabel")}
        </label>
        <input
          autoComplete="email"
          className="text-field__control"
          id="fragrance-waitlist-email"
          maxLength={320}
          name="email"
          required
          type="email"
        />
      </div>
      <label className="waitlist-form__consent">
        <input name="consent" required type="checkbox" />
        <span>{translate("waitlistConsent")}</span>
      </label>
      <button
        className="ui-button ui-button--primary"
        disabled={pending}
        type="submit"
      >
        {pending ? translate("waitlistSubmitting") : translate("waitlistSubmit")}
      </button>
      {message && (
        <p aria-live="polite" className="waitlist-form__message" role="status">
          {message}
        </p>
      )}
    </form>
  );
}
