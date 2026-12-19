import { hasLocale } from "next-intl";
import { notFound, redirect } from "next/navigation";
import { routing } from "@/i18n/routing";

type PolicyAliasPageProps = Readonly<{
  params: Promise<{ locale: string; slug: string }>;
}>;

export default async function PolicyAliasPage({
  params,
}: PolicyAliasPageProps) {
  const { locale, slug } = await params;
  if (
    !hasLocale(routing.locales, locale) ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  ) {
    notFound();
  }
  redirect(`/${locale}/pages/${slug}`);
}
