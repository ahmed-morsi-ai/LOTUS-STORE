import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { Container } from "@/components/ui/container";
import { routing } from "@/i18n/routing";
import { getCheckoutOptions } from "@/modules/checkout/data";

type CheckoutPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export async function generateMetadata({
  params,
}: CheckoutPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });
  return { title: translate("checkoutTitle") };
}

export default async function CheckoutPage({ params }: CheckoutPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const [options, translate] = await Promise.all([
    getCheckoutOptions(locale),
    getTranslations({ locale, namespace: "Storefront" }),
  ]);
  const unavailableMessage =
    options.status === "configuration"
      ? translate("checkoutConfigurationError")
      : translate("checkoutOptionsUnavailable");

  return (
    <Container>
      <main className="checkout-page">
        <h1 className="checkout-page__title">
          {translate("checkoutTitle")}
        </h1>
        {options.status === "ready" ? (
          <CheckoutForm locale={locale} options={options} />
        ) : (
          <p aria-live="polite" className="checkout-form__error" role="status">
            {unavailableMessage}
          </p>
        )}
      </main>
    </Container>
  );
}
