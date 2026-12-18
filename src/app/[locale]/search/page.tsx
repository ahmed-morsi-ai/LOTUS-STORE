import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CatalogListing } from "@/components/storefront/catalog-listing";
import { routing } from "@/i18n/routing";
import { searchCatalog } from "@/modules/catalog/storefront";

type SearchPageProps = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}>;

export async function generateMetadata({
  params,
}: Pick<SearchPageProps, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }

  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });
  return { title: translate("searchTitle") };
}

export default async function SearchPage({
  params,
  searchParams,
}: SearchPageProps) {
  const [{ locale }, queryParams] = await Promise.all([params, searchParams]);
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const rawQuery = typeof queryParams.q === "string" ? queryParams.q : "";
  const queryResult = z.string().trim().min(2).max(80).safeParse(rawQuery);
  const [products, translate] = await Promise.all([
    queryResult.success ? searchCatalog(locale, queryResult.data) : [],
    getTranslations({ locale, namespace: "Storefront" }),
  ]);

  return (
    <CatalogListing
      data={{
        title: null,
        description: null,
        image: null,
        products,
      }}
      locale={locale}
      message={queryResult.success ? undefined : translate("searchPrompt")}
      searchQuery={rawQuery.slice(0, 80)}
      showSearch
      title={translate("searchTitle")}
    />
  );
}
