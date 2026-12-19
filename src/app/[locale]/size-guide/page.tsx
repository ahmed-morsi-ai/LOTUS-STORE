import { hasLocale } from "next-intl";
import { notFound, redirect } from "next/navigation";
import { routing } from "@/i18n/routing";

type AliasPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export default async function SizeGuidePage({ params }: AliasPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  redirect(`/${locale}/pages/size-guide`);
}
