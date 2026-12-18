import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { CatalogListing } from "@/components/storefront/catalog-listing";
import { routing } from "@/i18n/routing";
import { getCategoryListing } from "@/modules/catalog/storefront";

type CategoryPageProps = Readonly<{
  params: Promise<{ locale: string; slug: string }>;
}>;

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }

  const data = await getCategoryListing(locale, slug);
  return data
    ? { title: data.title ?? undefined, description: data.description ?? undefined }
    : {};
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const data = await getCategoryListing(locale, slug);
  if (!data) {
    notFound();
  }

  return (
    <CatalogListing
      data={data}
      locale={locale}
      title={data.title ?? ""}
    />
  );
}
