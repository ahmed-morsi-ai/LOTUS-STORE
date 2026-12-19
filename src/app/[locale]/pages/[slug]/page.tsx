import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { notFound, redirect } from "next/navigation";
import { ContentPageRenderer } from "@/components/storefront/content-page-renderer";
import { routing } from "@/i18n/routing";
import { getContentPage } from "@/modules/cms/content-page";

type ContentPageRouteProps = Readonly<{
  params: Promise<{ locale: string; slug: string }>;
}>;

export async function generateMetadata({
  params,
}: ContentPageRouteProps): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  if (slug === "contact") {
    return { alternates: { canonical: `/${locale}/contact` } };
  }

  const page = await getContentPage(locale, slug);
  if (!page) {
    return {};
  }

  return {
    title: page.seoTitle ?? page.title,
    description: page.seoDescription ?? undefined,
  };
}

export default async function ContentPageRoute({
  params,
}: ContentPageRouteProps) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  if (slug === "contact") {
    redirect(`/${locale}/contact`);
  }

  const page = await getContentPage(locale, slug);
  if (!page) {
    notFound();
  }

  return (
    <ContentPageRenderer
      blocks={page.blocks}
      locale={locale}
      showLegalDraftNotice={page.showLegalDraftNotice}
      title={page.title}
    />
  );
}
