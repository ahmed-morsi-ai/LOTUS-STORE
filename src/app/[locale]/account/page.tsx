import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AccountPageShell } from "@/components/account/account-page-shell";
import { ProfileForm } from "@/components/account/profile-form";
import { routing } from "@/i18n/routing";
import { requireAccountClient } from "@/modules/account/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { z } from "zod";

type AccountPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

const profileSchema = z.object({
  full_name: z.string().nullable(),
  phone: z.string().nullable(),
  preferred_locale: z.enum(["ar", "en"]),
});

export async function generateMetadata({
  params,
}: AccountPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({ locale, namespace: "Account" });
  return { title: translate("profileTitle") };
}

export default async function AccountPage({ params }: AccountPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const translate = await getTranslations({ locale, namespace: "Account" });
  if (!isPublicSupabaseConfigured()) {
    const authTranslate = await getTranslations({
      locale,
      namespace: "Auth",
    });
    return (
      <AccountPageShell locale={locale} title={translate("profileTitle")}>
        <p aria-live="polite" className="account-page__message" role="status">
          {authTranslate("authenticationNotConfigured")}
        </p>
      </AccountPageShell>
    );
  }

  const account = await requireAccountClient(locale, `/${locale}/account`);
  if (account.status !== "ready") {
    return (
      <AccountPageShell locale={locale} title={translate("profileTitle")}>
        <p aria-live="polite" className="account-page__message" role="status">
          {translate("ordersUnavailable")}
        </p>
      </AccountPageShell>
    );
  }

  const profileResult = await account.supabase
    .from("customer_profiles")
    .select("full_name, phone, preferred_locale")
    .eq("user_id", account.user.id)
    .maybeSingle();

  let profile = { full_name: "", phone: "", preferred_locale: locale };
  let profileError = Boolean(profileResult.error);
  if (profileResult.error) {
    console.error("Unable to load customer profile", profileResult.error);
  } else if (profileResult.data) {
    const parsed = profileSchema.safeParse(profileResult.data);
    if (parsed.success) {
      profile = {
        full_name: parsed.data.full_name ?? "",
        phone: parsed.data.phone ?? "",
        preferred_locale: parsed.data.preferred_locale,
      };
    } else {
      console.error("Invalid customer profile response", parsed.error);
      profileError = true;
    }
  }

  return (
    <AccountPageShell locale={locale} title={translate("profileTitle")}>
      {profileError && (
        <p aria-live="polite" className="account-page__message" role="status">
          {translate("profileFailed")}
        </p>
      )}
      <ProfileForm
        fullName={profile.full_name}
        locale={locale}
        phone={profile.phone}
        preferredLocale={profile.preferred_locale}
      />
    </AccountPageShell>
  );
}
