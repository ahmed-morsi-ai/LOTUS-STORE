import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { CartItems } from "@/components/storefront/cart-items";
import { CartTotals } from "@/components/storefront/cart-totals";
import { Container } from "@/components/ui/container";
import { routing } from "@/i18n/routing";

type CartPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export async function generateMetadata({
  params,
}: CartPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });
  return { title: translate("cartTitle") };
}

export default async function CartPage({ params }: CartPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });

  return (
    <Container>
      <main className="cart-page">
        <h1 className="cart-page__title">{translate("cartTitle")}</h1>
        <CartItems locale={locale} />
        <CartTotals locale={locale} />
      </main>
    </Container>
  );
}
