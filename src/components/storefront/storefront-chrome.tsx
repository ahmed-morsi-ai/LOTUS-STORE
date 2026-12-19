import Image from "next/image";
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import { CmsLink } from "@/components/storefront/cms-link";
import { CartControl } from "@/components/storefront/cart-control";
import { Link } from "@/i18n/navigation";
import type {
  StorefrontLocale,
  StorefrontShellData,
} from "@/modules/cms/storefront-shell";

type StorefrontChromeProps = Readonly<{
  data: StorefrontShellData;
  locale: StorefrontLocale;
}>;

export function StorefrontChrome({ data, locale }: StorefrontChromeProps) {
  const translate = useTranslations("Storefront");
  const otherLocale = locale === "ar" ? "en" : "ar";
  const site = data.site;
  const hasFooterContent = Boolean(
    site?.brandName ||
      site?.tagline ||
      site?.contactEmail ||
      site?.contactPhone ||
      site?.contactAddress ||
      data.footerNavigation.length ||
      data.socialLinks.length,
  );

  return (
    <>
      <header className="store-header">
        {data.announcements.length > 0 && (
          <aside
            className="store-announcement"
            aria-label={translate("announcementLabel")}
          >
            <Container className="store-announcement__items">
              {data.announcements.map((announcement) => {
                const content = <span>{announcement.message}</span>;

                return announcement.href ? (
                  <CmsLink
                    key={announcement.id}
                    href={announcement.href}
                    locale={locale}
                  >
                    {content}
                  </CmsLink>
                ) : (
                  <p key={announcement.id}>{content}</p>
                );
              })}
            </Container>
          </aside>
        )}

        <Container className="store-header__inner">
          {(site?.brandName || site?.logo) && (
            <Link
              className="store-brand"
              href="/"
              aria-label={site.brandName ?? site.logo?.alt}
            >
              {site.logo && (
                <Image
                  src={site.logo.url}
                  alt={site.logo.alt}
                  width={176}
                  height={64}
                  unoptimized
                />
              )}
              {site.brandName && (
                <span className="store-brand__name">{site.brandName}</span>
              )}
              {site.tagline && (
                <span className="store-brand__tagline">{site.tagline}</span>
              )}
            </Link>
          )}

          {data.primaryNavigation.length > 0 && (
            <nav
              className="store-navigation"
              aria-label={translate("navigationLabel")}
            >
              <ul>
                {data.primaryNavigation.map((item) => (
                  <li key={item.id}>
                    <CmsLink href={item.href} locale={locale}>
                      {item.label}
                    </CmsLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <CartControl />

          <Link
            className="store-language-switch"
            href="/"
            locale={otherLocale}
          >
            {translate("language")}
          </Link>
        </Container>
      </header>

      {hasFooterContent ? (
        <footer className="store-footer">
          <Container className="store-footer__inner">
            {site && (site.brandName || site.tagline) && (
              <div className="store-footer__brand">
                {site.brandName && <p>{site.brandName}</p>}
                {site.tagline && <p>{site.tagline}</p>}
              </div>
            )}

            {data.footerNavigation.length > 0 && (
              <nav
                className="store-footer__navigation"
                aria-label={translate("footerNavigationLabel")}
              >
                <ul>
                  {data.footerNavigation.map((item) => (
                    <li key={item.id}>
                      <CmsLink href={item.href} locale={locale}>
                        {item.label}
                      </CmsLink>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            {(site?.contactEmail ||
              site?.contactPhone ||
              site?.contactAddress) && (
              <address className="store-footer__contact">
                {site.contactEmail && (
                  <a href={`mailto:${site.contactEmail}`}>
                    {site.contactEmail}
                  </a>
                )}
                {site.contactPhone && <span>{site.contactPhone}</span>}
                {site.contactAddress && <span>{site.contactAddress}</span>}
              </address>
            )}

            {data.socialLinks.length > 0 && (
              <ul className="store-footer__social">
                {data.socialLinks.map((item) => (
                  <li key={item.id}>
                    <a href={item.href}>{item.label}</a>
                  </li>
                ))}
              </ul>
            )}
          </Container>
        </footer>
      ) : null}
    </>
  );
}
