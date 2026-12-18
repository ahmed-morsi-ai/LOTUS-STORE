import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { HomepageRenderer } from "@/components/storefront/homepage-renderer";
import { Container } from "@/components/ui/container";
import { routing } from "@/i18n/routing";
import { getHomepageData } from "@/modules/cms/homepage";

type HomePageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const [homepage, translate] = await Promise.all([
    getHomepageData(locale),
    getTranslations({ locale, namespace: "Storefront" }),
  ]);

  if (homepage.hasPublishedContent) {
    return <HomepageRenderer locale={locale} sections={homepage.sections} />;
  }

  return (
    <Container>
      <main className="empty-store" aria-labelledby="empty-store-title">
        <h1 id="empty-store-title">{translate("emptyTitle")}</h1>
        <p className="empty-store__description">
          {translate("emptyDescription")}
        </p>
      </main>
    </Container>
  );
}
