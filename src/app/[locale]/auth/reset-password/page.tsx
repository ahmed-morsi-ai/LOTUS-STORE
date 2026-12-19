import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AuthPage } from "@/components/auth/auth-page";
import { routing } from "@/i18n/routing";
import { safeNextPath } from "@/modules/auth/redirects";

type ResetPasswordPageProps = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}>;

export async function generateMetadata({
  params,
}: ResetPasswordPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({ locale, namespace: "Auth" });
  return { title: translate("resetPasswordTitle") };
}

export default async function ResetPasswordPage({
  params,
  searchParams,
}: ResetPasswordPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const query = await searchParams;
  const next = safeNextPath(
    Array.isArray(query.next) ? null : query.next,
    `/${locale}/account`,
  );
  return (
    <AuthPage
      locale={locale}
      mode="reset"
      next={next}
    />
  );
}
