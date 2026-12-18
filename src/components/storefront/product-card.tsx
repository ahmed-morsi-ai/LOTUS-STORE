import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

type ProductCardProduct = Readonly<{
  id: string;
  slug: string;
  name: string;
  image: { url: string; alt: string } | null;
  priceFromPiasters: number | null;
  preview: boolean;
}>;

type ProductCardProps = Readonly<{
  product: ProductCardProduct;
  locale: StorefrontLocale;
}>;

function formatPrice(pricePiasters: number, locale: StorefrontLocale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(pricePiasters / 100);
}

export function ProductCard({ product, locale }: ProductCardProps) {
  const translate = useTranslations("Storefront");

  return (
    <article className="homepage-product-card">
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
        <span className="homepage-product-card__name">{product.name}</span>
        {product.priceFromPiasters !== null && (
          <span className="homepage-product-card__price">
            {translate("priceFrom", {
              price: formatPrice(product.priceFromPiasters, locale),
            })}
          </span>
        )}
        {product.preview && (
          <span className="homepage-product-card__preview">
            {translate("previewLabel")}
          </span>
        )}
      </Link>
    </article>
  );
}
