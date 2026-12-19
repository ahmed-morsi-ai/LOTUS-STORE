import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AuthPage } from "@/components/auth/auth-page";
import { routing } from "@/i18n/routing";
import { safeNextPath } from "@/modules/auth/redirects";

type LoginPageProps = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[]; error?: string }>;
}>;

export async function generateMetadata({
  params,
}: LoginPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({ locale, namespace: "Auth" });
  return { title: translate("loginTitle") };
}

export default async function LoginPage({
  params,
  searchParams,
}: LoginPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const query = await searchParams;
  const next = safeNextPath(
    Array.isArray(query.next) ? null : query.next,
    `/${locale}/account`,
  );
  const notice = query.error === "callback" ? "authCallbackError" : undefined;

  return <AuthPage locale={locale} mode="login" next={next} notice={notice} />;
}
