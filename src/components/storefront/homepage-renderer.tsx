import Image from "next/image";
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import { CmsLink } from "@/components/storefront/cms-link";
import { Link } from "@/i18n/navigation";
import type {
  HomepageBlock,
  HomepageSection,
} from "@/modules/cms/homepage";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

type HomepageRendererProps = Readonly<{
  locale: StorefrontLocale;
  sections: HomepageSection[];
}>;

function isVisibleBlock(block: HomepageBlock) {
  return (
    block.kind !== "spacer" &&
    (block.kind !== "product_grid" || block.products.length > 0)
  );
}

function formatPrice(pricePiasters: number, locale: StorefrontLocale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(pricePiasters / 100);
}

function HomepageBlockRenderer({
  block,
  locale,
  isPageHeading,
}: Readonly<{
  block: HomepageBlock;
  locale: StorefrontLocale;
  isPageHeading: boolean;
}>) {
  const translate = useTranslations("Storefront");

  switch (block.kind) {
    case "heading": {
      const Heading = isPageHeading
        ? "h1"
        : block.level === 2
          ? "h2"
          : "h3";
      return (
        <Heading
          className="homepage-block__heading"
          id={`homepage-block-${block.id}`}
        >
          {block.text}
        </Heading>
      );
    }
    case "text":
      return <p className="homepage-block__text">{block.text}</p>;
    case "image":
      return (
        <figure className="homepage-image">
          <Image
            src={block.url}
            alt={block.alt}
            width={1600}
            height={1000}
            unoptimized
          />
        </figure>
      );
    case "cta":
      return (
        <CmsLink
          className="homepage-cta"
          href={block.href}
          locale={locale}
        >
          {block.label}
        </CmsLink>
      );
    case "product_grid":
      if (block.products.length === 0) {
        return null;
      }

      return (
        <ul className="homepage-product-grid">
          {block.products.map((product) => (
            <li className="homepage-product-card" key={product.id}>
              <Link
                className="homepage-product-card__link"
                href={`/products/${product.slug}`}
                locale={locale}
              >
                {product.image && (
                  <Image
                    className="homepage-product-card__image"
                    src={product.image.url}
                    alt={product.image.alt}
                    width={720}
                    height={900}
                    unoptimized
                  />
                )}
                <span className="homepage-product-card__name">
                  {product.name}
                </span>
                {product.pricePiasters !== null && (
                  <span className="homepage-product-card__price">
                    {translate("priceFrom", {
                      price: formatPrice(product.pricePiasters, locale),
                    })}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      );
    case "spacer":
      return (
        <div
          aria-hidden="true"
          className={`homepage-spacer homepage-spacer--${block.size}`}
        />
      );
  }
}

export function HomepageRenderer({
  locale,
  sections,
}: HomepageRendererProps) {
  const visibleSections = sections.filter(
    (section) =>
      section.title !== null || section.blocks.some(isVisibleBlock),
  );
  const firstTitleSectionId = visibleSections.find(
    (section) => section.title !== null,
  )?.id;
  const firstHeadingBlockId = firstTitleSectionId
    ? null
    : visibleSections
        .flatMap((section) => section.blocks)
        .find((block) => block.kind === "heading")?.id;

  return (
    <main className="homepage">
      {visibleSections.map((section) => {
        const titleId = `homepage-section-${section.id}`;
        const firstBlockHeading = section.blocks.find(
          (block) => block.kind === "heading",
        );
        const sectionLabelId = section.title
          ? titleId
          : firstBlockHeading
            ? `homepage-block-${firstBlockHeading.id}`
            : undefined;
        const sectionHeadingIsPageHeading =
          section.title !== null && section.id === firstTitleSectionId;

        return (
          <section
            aria-labelledby={sectionLabelId}
            className={`homepage-section homepage-section--${section.type}`}
            key={section.id}
          >
            <Container className="homepage-section__inner">
              {section.title &&
                (sectionHeadingIsPageHeading ? (
                  <h1 className="homepage-section__title" id={titleId}>
                    {section.title}
                  </h1>
                ) : (
                  <h2 className="homepage-section__title" id={titleId}>
                    {section.title}
                  </h2>
                ))}
              <div className="homepage-section__blocks">
                {section.blocks.map((block) => (
                  <HomepageBlockRenderer
                    block={block}
                    isPageHeading={block.id === firstHeadingBlockId}
                    key={block.id}
                    locale={locale}
                  />
                ))}
              </div>
            </Container>
          </section>
        );
      })}
    </main>
  );
}
