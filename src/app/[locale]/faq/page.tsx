import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/container";
import { routing } from "@/i18n/routing";
import { getPublishedFaqItems } from "@/modules/cms/faq";

type FaqPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export async function generateMetadata({
  params,
}: FaqPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }

  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });
  return { title: translate("faqTitle") };
}

export default async function FaqPage({ params }: FaqPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const [items, translate] = await Promise.all([
    getPublishedFaqItems(locale),
    getTranslations({ locale, namespace: "Storefront" }),
  ]);

  return (
    <Container>
      <main className="cms-page">
        <h1 className="cms-page__title">{translate("faqTitle")}</h1>
        {items.length > 0 ? (
          <div className="faq-list">
            {items.map((item) => (
              <details className="faq-item" key={item.id}>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        ) : (
          <p className="catalog-page__message" role="status">
            {translate("faqEmpty")}
          </p>
        )}
      </main>
    </Container>
  );
}
