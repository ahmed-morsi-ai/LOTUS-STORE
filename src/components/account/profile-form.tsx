"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import {
  updateCustomerProfileAction,
  type ProfileActionState,
} from "@/modules/account/actions";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

const initialState: ProfileActionState = { status: "idle" };
const statusMessage: Record<
  Exclude<ProfileActionState["status"], "idle">,
  string
> = {
  invalid: "profileInvalid",
  failed: "profileFailed",
  not_configured: "profileNotConfigured",
  saved: "profileSaved",
};

export function ProfileForm({
  locale,
  fullName,
  phone,
  preferredLocale,
}: Readonly<{
  locale: StorefrontLocale;
  fullName: string;
  phone: string;
  preferredLocale: StorefrontLocale;
}>) {
  const translate = useTranslations("Account");
  const [state, formAction, pending] = useActionState(
    updateCustomerProfileAction,
    initialState,
  );

  return (
    <form action={formAction} className="account-profile-form">
      <input name="locale" type="hidden" value={locale} />
      <div className="text-field">
        <label className="text-field__label" htmlFor="account-full-name">
          {translate("fullName")}
        </label>
        <input
          autoComplete="name"
          className="text-field__control"
          id="account-full-name"
          maxLength={160}
          minLength={2}
          name="full_name"
          defaultValue={fullName}
        />
      </div>
      <div className="text-field">
        <label className="text-field__label" htmlFor="account-phone">
          {translate("phone")}
        </label>
        <input
          autoComplete="tel"
          className="text-field__control"
          id="account-phone"
          maxLength={40}
          name="phone"
          type="tel"
          defaultValue={phone}
        />
      </div>
      <div className="text-field">
        <label className="text-field__label" htmlFor="account-preferred-locale">
          {translate("preferredLocale")}
        </label>
        <select
          className="text-field__control"
          defaultValue={preferredLocale}
          id="account-preferred-locale"
          name="preferred_locale"
        >
          <option value="ar">{translate("arabic")}</option>
          <option value="en">{translate("english")}</option>
        </select>
      </div>
      <button
        className="ui-button ui-button--primary"
        disabled={pending}
        type="submit"
      >
        {pending ? translate("saving") : translate("saveProfile")}
      </button>
      {state.status !== "idle" && (
        <p aria-live="polite" className="account-profile-form__message" role="status">
          {translate(statusMessage[state.status])}
        </p>
      )}
    </form>
  );
}
