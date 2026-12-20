import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ContentPageRenderer } from "@/components/storefront/content-page-renderer";
import { routing } from "@/i18n/routing";
import { getContentPage } from "@/modules/cms/content-page";

type AliasPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export default async function AboutPage({ params }: AliasPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const page = await getContentPage(locale, "about");
  if (page) {
    return (
      <ContentPageRenderer
        blocks={page.blocks}
        locale={locale}
        showLegalDraftNotice={page.showLegalDraftNotice}
        title={page.title}
      />
    );
  }
  const translate = await getTranslations({ locale, namespace: "Storefront" });
  return (
    <main className="storefront-empty" aria-live="polite">
      <h1>{translate("emptyTitle")}</h1>
      <p>{translate("emptyDescription")}</p>
    </main>
  );
}
