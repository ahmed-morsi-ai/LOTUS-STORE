import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/storefront/product-detail";
import { routing } from "@/i18n/routing";
import { getProductPage } from "@/modules/catalog/storefront";

type ProductPageProps = Readonly<{
  params: Promise<{ locale: string; slug: string }>;
}>;

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }

  const data = await getProductPage(locale, slug);
  if (!data) {
    return {};
  }

  return {
    title: data.product.name,
    description: data.product.description ?? undefined,
    openGraph: {
      title: data.product.name,
      description: data.product.description ?? undefined,
      images: data.gallery.map((image) => image.url),
    },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const data = await getProductPage(locale, slug);
  if (!data) {
    notFound();
  }

  return <ProductDetail data={data} locale={locale} />;
}
