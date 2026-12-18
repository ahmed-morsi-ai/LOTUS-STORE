import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { CatalogListing } from "@/components/storefront/catalog-listing";
import { routing } from "@/i18n/routing";
import { getShopListing } from "@/modules/catalog/storefront";

type ShopPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export async function generateMetadata({
  params,
}: ShopPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }

  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });
  return { title: translate("shopTitle") };
}

export default async function ShopPage({ params }: ShopPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const [data, translate] = await Promise.all([
    getShopListing(locale),
    getTranslations({ locale, namespace: "Storefront" }),
  ]);

  return (
    <CatalogListing
      data={data}
      locale={locale}
      title={translate("shopTitle")}
    />
  );
}
