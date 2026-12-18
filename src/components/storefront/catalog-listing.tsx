import Image from "next/image";
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";
import type { CatalogListingData } from "@/modules/catalog/storefront";
import { ProductCard } from "@/components/storefront/product-card";

type CatalogListingProps = Readonly<{
  data: CatalogListingData;
  locale: StorefrontLocale;
  title: string;
  searchQuery?: string;
  showSearch?: boolean;
  message?: string;
}>;

export function CatalogListing({
  data,
  locale,
  title,
  searchQuery,
  showSearch = false,
  message,
}: CatalogListingProps) {
  const translate = useTranslations("Storefront");

  return (
    <Container>
      <main className="catalog-page">
        <header className="catalog-page__intro">
          <h1 className="catalog-page__title">{title}</h1>
          {data.description && (
            <p className="catalog-page__description">{data.description}</p>
          )}
          {data.image && (
            <Image
              className="catalog-page__image"
              src={data.image.url}
              alt={data.image.alt}
              width={1600}
              height={900}
              unoptimized
            />
          )}
        </header>

        {showSearch && (
          <form
            action={`/${locale}/search`}
            className="catalog-search"
            method="get"
          >
            <div className="text-field catalog-search__field">
              <label className="text-field__label" htmlFor="catalog-search">
                {translate("searchLabel")}
              </label>
              <input
                autoComplete="off"
                className="text-field__control"
                defaultValue={searchQuery}
                id="catalog-search"
                maxLength={80}
                minLength={2}
                name="q"
                placeholder={translate("searchPlaceholder")}
                type="search"
              />
            </div>
            <button className="ui-button ui-button--primary" type="submit">
              {translate("searchSubmit")}
            </button>
          </form>
        )}

        {data.products.length > 0 ? (
          <ul className="homepage-product-grid">
            {data.products.map((product) => (
              <li key={product.id}>
                <ProductCard locale={locale} product={product} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="catalog-page__message" role="status">
            {message ?? translate("noProducts")}
          </p>
        )}
      </main>
    </Container>
  );
}
