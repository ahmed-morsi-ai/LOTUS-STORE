import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { OrderTrackingForm } from "@/components/orders/order-tracking-form";
import { Container } from "@/components/ui/container";
import { routing } from "@/i18n/routing";

type OrderTrackingPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export async function generateMetadata({
  params,
}: OrderTrackingPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });
  return { title: translate("trackingTitle") };
}

export default async function OrderTrackingPage({
  params,
}: OrderTrackingPageProps) {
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
      <main className="tracking-page">
        <h1 className="tracking-page__title">
          {translate("trackingTitle")}
        </h1>
        <p className="tracking-page__description">
          {translate("trackingDescription")}
        </p>
        <OrderTrackingForm locale={locale} />
      </main>
    </Container>
  );
}
