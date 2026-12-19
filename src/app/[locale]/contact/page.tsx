import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/container";
import { CmsBlockRenderer } from "@/components/storefront/homepage-renderer";
import { routing } from "@/i18n/routing";
import { getContentPage } from "@/modules/cms/content-page";
import { getStorefrontShell } from "@/modules/cms/storefront-shell";

type ContactPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

function phoneLinks(value: string) {
  const cleaned = value.trim();
  if (!/^\+?[0-9\s().-]{7,32}$/.test(cleaned)) {
    return null;
  }

  return `tel:${cleaned.replace(/[^\d+]/g, "")}`;
}

export async function generateMetadata({
  params,
}: ContactPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const [translate, page] = await Promise.all([
    getTranslations({ locale, namespace: "Contact" }),
    getContentPage(locale, "contact"),
  ]);
  return {
    title: page?.seoTitle ?? page?.title ?? translate("title"),
    description: page?.seoDescription ?? undefined,
  };
}

export default async function ContactPage({ params }: ContactPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const [shell, page, translate] = await Promise.all([
    getStorefrontShell(locale),
    getContentPage(locale, "contact"),
    getTranslations({ locale, namespace: "Contact" }),
  ]);
  const site = shell.site;
  const phone = site?.contactPhone ? phoneLinks(site.contactPhone) : null;
  const whatsappUrl = site?.whatsappNumber
    ? `https://wa.me/${site.whatsappNumber.replace(/\D/g, "")}`
    : null;
  const hasContactDetails = Boolean(
    site?.contactEmail ||
      site?.contactPhone ||
      site?.whatsappNumber ||
      site?.contactAddress ||
      site?.workingHours ||
      shell.socialLinks.length > 0,
  );

  return (
    <Container>
      <main className="contact-page">
        <h1 className="contact-page__title">
          {page?.title ?? translate("title")}
        </h1>
        {!hasContactDetails ? (
          <p aria-live="polite" className="contact-page__empty" role="status">
            {translate("empty")}
          </p>
        ) : (
          <dl className="contact-page__details">
            {site?.contactPhone && (
              <div>
                <dt>{translate("phone")}</dt>
                <dd>
                  {phone ? (
                    <a href={phone}>{site.contactPhone}</a>
                  ) : (
                    site.contactPhone
                  )}
                </dd>
              </div>
            )}
            {whatsappUrl && (
              <div>
                <dt>{translate("whatsapp")}</dt>
                <dd>
                  <a href={whatsappUrl} rel="noreferrer" target="_blank">
                    {translate("whatsapp")}
                  </a>
                </dd>
              </div>
            )}
            {site?.contactEmail && (
              <div>
                <dt>{translate("email")}</dt>
                <dd>
                  <a href={`mailto:${site.contactEmail}`}>
                    {site.contactEmail}
                  </a>
                </dd>
              </div>
            )}
            {site?.contactAddress && (
              <div>
                <dt>{translate("address")}</dt>
                <dd>{site.contactAddress}</dd>
              </div>
            )}
            {site?.workingHours && (
              <div>
                <dt>{translate("workingHours")}</dt>
                <dd>{site.workingHours}</dd>
              </div>
            )}
            {shell.socialLinks.length > 0 && (
              <div>
                <dt>{translate("social")}</dt>
                <dd>
                  <ul>
                    {shell.socialLinks.map((social) => (
                      <li key={social.id}>
                        <a
                          href={social.href}
                          rel="noreferrer"
                          target="_blank"
                        >
                          {social.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
          </dl>
        )}
        {page && (
          <div className="homepage-section__blocks">
            {page.blocks.map((block) => (
              <CmsBlockRenderer
                block={block}
                isPageHeading={false}
                key={block.id}
                locale={locale}
              />
            ))}
          </div>
        )}
      </main>
    </Container>
  );
}
