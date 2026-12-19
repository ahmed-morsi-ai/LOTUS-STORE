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
    return { telephone: null, whatsapp: null };
  }

  const telephone = `tel:${cleaned.replace(/[^\d+]/g, "")}`;
  const hasInternationalPrefix =
    cleaned.startsWith("+") ||
    cleaned.startsWith("00") ||
    cleaned.startsWith("20");
  let digits = cleaned.replace(/\D/g, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (
    !hasInternationalPrefix &&
    digits.startsWith("0") &&
    digits.length >= 8 &&
    digits.length <= 12
  ) {
    digits = `20${digits.slice(1)}`;
  }
  const whatsapp =
    (hasInternationalPrefix || digits.startsWith("20")) &&
    digits.length >= 8 &&
    digits.length <= 15
      ? `https://wa.me/${digits}`
      : null;
  return { telephone, whatsapp };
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
  const hasContactDetails = Boolean(
    site?.contactEmail ||
      site?.contactPhone ||
      site?.contactAddress ||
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
                  {phone?.telephone ? (
                    <a href={phone.telephone}>{site.contactPhone}</a>
                  ) : (
                    site.contactPhone
                  )}
                  {phone?.whatsapp && (
                    <a href={phone.whatsapp} rel="noreferrer" target="_blank">
                      {translate("whatsapp")}
                    </a>
                  )}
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
