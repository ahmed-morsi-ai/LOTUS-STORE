import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { CatalogListing } from "@/components/storefront/catalog-listing";
import { routing } from "@/i18n/routing";
import { getCollectionListing } from "@/modules/catalog/storefront";

type CollectionPageProps = Readonly<{
  params: Promise<{ locale: string; slug: string }>;
}>;

export async function generateMetadata({
  params,
}: CollectionPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }

  const data = await getCollectionListing(locale, slug);
  return data
    ? { title: data.title ?? undefined, description: data.description ?? undefined }
    : {};
}

export default async function CollectionPage({ params }: CollectionPageProps) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const data = await getCollectionListing(locale, slug);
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
