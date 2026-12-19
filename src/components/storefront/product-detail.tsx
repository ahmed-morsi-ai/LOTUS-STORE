"use client";

import Image from "next/image";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import { FragranceWaitlistForm } from "@/components/storefront/fragrance-waitlist-form";
import { formatPiasters } from "@/modules/cart/formatting";
import { useCart } from "@/components/storefront/cart-provider";
import type { ProductPageData } from "@/modules/catalog/storefront";
import type {
  FashionProductDetails,
  FragranceProductDetails,
  ProductDetails,
} from "@/modules/catalog/product-details";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

type ProductDetailProps = Readonly<{
  data: ProductPageData;
  locale: StorefrontLocale;
}>;

function localized(
  arabic: string | null | undefined,
  english: string | null | undefined,
  locale: StorefrontLocale,
) {
  const value = locale === "ar" ? arabic : english;
  return value?.trim() || null;
}

function piastersAsDecimal(pricePiasters: number) {
  const amount = BigInt(pricePiasters);
  return `${amount / BigInt(100)}.${(amount % BigInt(100))
    .toString()
    .padStart(2, "0")}`;
}

function formatVolume(volumeMl: number, locale: StorefrontLocale) {
  return `${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    maximumFractionDigits: 2,
  }).format(volumeMl)} ml`;
}

function ProductField({
  label,
  value,
}: Readonly<{ label: string; value: string | null | undefined }>) {
  if (!value) {
    return null;
  }

  return (
    <div className="product-facts__section">
      <h3>{label}</h3>
      <p>{value}</p>
    </div>
  );
}

function CustomAttributes({
  details,
  locale,
  label,
}: Readonly<{
  details: ProductDetails;
  locale: StorefrontLocale;
  label: string;
}>) {
  const attributes = details.custom_attributes?.flatMap((attribute) => {
    const name = localized(attribute.label_ar, attribute.label_en, locale);
    const value = localized(attribute.value_ar, attribute.value_en, locale);
    return name && value ? [{ name, value }] : [];
  });

  if (!attributes?.length) {
    return null;
  }

  return (
    <section className="product-facts__section">
      <h3>{label}</h3>
      {attributes.map((attribute) => (
        <p key={`${attribute.name}:${attribute.value}`}>
          <strong>{attribute.name}: </strong>
          {attribute.value}
        </p>
      ))}
    </section>
  );
}

function FashionFacts({
  details,
  selectedSize,
  locale,
}: Readonly<{
  details: FashionProductDetails;
  selectedSize: string | null;
  locale: StorefrontLocale;
}>) {
  const translate = useTranslations("Storefront");
  const measurements = details.measurements_cm ?? [];

  return (
    <>
      <ProductField
        label={translate("fabricLabel")}
        value={localized(details.fabric_ar, details.fabric_en, locale)}
      />
      <ProductField
        label={translate("careLabel")}
        value={localized(details.care_ar, details.care_en, locale)}
      />
      <ProductField
        label={translate("fitNoteLabel")}
        value={localized(details.fit_note_ar, details.fit_note_en, locale)}
      />
      <ProductField
        label={translate("originCountryLabel")}
        value={localized(
          details.origin_country_ar,
          details.origin_country_en,
          locale,
        )}
      />
      {measurements.length > 0 && (
        <section className="product-facts__section">
          <h3>{translate("measurementsLabel")}</h3>
          <table className="product-measurements">
            <thead>
              <tr>
                <th scope="col">{translate("sizeLabel")}</th>
                <th scope="col">{translate("measurementLabel")}</th>
                <th scope="col">cm</th>
              </tr>
            </thead>
            <tbody>
              {measurements.flatMap((group) =>
                group.measurements.map((measurement, index) => (
                  <tr
                    aria-current={
                      group.size === selectedSize ? "true" : undefined
                    }
                    key={`${group.size}:${measurement.label_en}:${index}`}
                  >
                    <th scope="row">{index === 0 ? group.size : ""}</th>
                    <td>
                      {localized(
                        measurement.label_ar,
                        measurement.label_en,
                        locale,
                      )}
                    </td>
                    <td>{measurement.value_cm}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </section>
      )}
      <CustomAttributes
        details={details}
        label={translate("customAttributesLabel")}
        locale={locale}
      />
    </>
  );
}

function Notes({
  details,
  locale,
}: Readonly<{
  details: FragranceProductDetails;
  locale: StorefrontLocale;
}>) {
  const translate = useTranslations("Storefront");
  const tiers = [
    ["top", translate("topNotesLabel")],
    ["middle", translate("middleNotesLabel")],
    ["base", translate("baseNotesLabel")],
  ] as const;

  return (
    <>
      {tiers.map(([key, label]) => {
        const tier = details.notes?.[key];
        const values = locale === "ar" ? tier?.ar : tier?.en;
        if (!values?.length) {
          return null;
        }

        return (
          <ProductField
            key={key}
            label={label}
            value={values.join(locale === "ar" ? "، " : ", ")}
          />
        );
      })}
    </>
  );
}

function FragranceFacts({
  details,
  locale,
}: Readonly<{
  details: FragranceProductDetails;
  locale: StorefrontLocale;
}>) {
  const translate = useTranslations("Storefront");
  const hasLocalizedNotes = (["top", "middle", "base"] as const).some(
    (tier) => (details.notes?.[tier]?.[locale]?.length ?? 0) > 0,
  );

  return (
    <>
      <ProductField
        label={translate("concentrationLabel")}
        value={localized(
          details.concentration_ar,
          details.concentration_en,
          locale,
        )}
      />
      {hasLocalizedNotes && (
        <section className="product-facts__section">
          <h3>{translate("notesLabel")}</h3>
          <Notes details={details} locale={locale} />
        </section>
      )}
      <ProductField
        label={translate("usageLabel")}
        value={localized(details.usage_ar, details.usage_en, locale)}
      />
      <ProductField
        label={translate("ingredientsLabel")}
        value={localized(details.ingredients_ar, details.ingredients_en, locale)}
      />
      <ProductField
        label={translate("warningsLabel")}
        value={localized(details.warnings_ar, details.warnings_en, locale)}
      />
      <ProductField
        label={translate("originCountryLabel")}
        value={localized(
          details.origin_country_ar,
          details.origin_country_en,
          locale,
        )}
      />
      <ProductField
        label={translate("shelfLifeLabel")}
        value={localized(details.shelf_life_ar, details.shelf_life_en, locale)}
      />
      <ProductField
        label={translate("manufacturerLabel")}
        value={localized(
          details.manufacturer_label_ar,
          details.manufacturer_label_en,
          locale,
        )}
      />
      <CustomAttributes
        details={details}
        label={translate("customAttributesLabel")}
        locale={locale}
      />
    </>
  );
}

function ProductFacts({
  details,
  selectedSize,
  locale,
}: Readonly<{
  details: ProductDetails | null;
  selectedSize: string | null;
  locale: StorefrontLocale;
}>) {
  const translate = useTranslations("Storefront");

  if (!details) {
    return null;
  }

  const hasCustomAttributes = details.custom_attributes?.some(
    (attribute) =>
      localized(attribute.label_ar, attribute.label_en, locale) &&
      localized(attribute.value_ar, attribute.value_en, locale),
  );
  const hasNotes =
    details.kind === "fragrance" &&
    (["top", "middle", "base"] as const).some((tier) => {
      const notes = details.notes?.[tier];
      return (locale === "ar" ? notes?.ar : notes?.en)?.length;
    });
  const hasMeasurements =
    details.kind === "fashion" &&
    details.measurements_cm?.some((group) => group.measurements.length > 0);
  const hasFields =
    details.kind === "fashion"
      ? [
          localized(details.fabric_ar, details.fabric_en, locale),
          localized(details.care_ar, details.care_en, locale),
          localized(details.fit_note_ar, details.fit_note_en, locale),
          localized(
            details.origin_country_ar,
            details.origin_country_en,
            locale,
          ),
        ].some(Boolean)
      : [
          localized(details.concentration_ar, details.concentration_en, locale),
          localized(details.usage_ar, details.usage_en, locale),
          localized(details.ingredients_ar, details.ingredients_en, locale),
          localized(details.warnings_ar, details.warnings_en, locale),
          localized(
            details.origin_country_ar,
            details.origin_country_en,
            locale,
          ),
          localized(details.shelf_life_ar, details.shelf_life_en, locale),
          localized(
            details.manufacturer_label_ar,
            details.manufacturer_label_en,
            locale,
          ),
        ].some(Boolean);

  if (!hasFields && !hasCustomAttributes && !hasNotes && !hasMeasurements) {
    return null;
  }

  return (
    <section className="product-facts" aria-labelledby="product-facts-title">
      <h2 id="product-facts-title">{translate("productFacts")}</h2>
      {details.kind === "fashion" ? (
        <FashionFacts
          details={details}
          locale={locale}
          selectedSize={selectedSize}
        />
      ) : (
        <FragranceFacts details={details} locale={locale} />
      )}
    </section>
  );
}

export function ProductDetail({ data, locale }: ProductDetailProps) {
  const translate = useTranslations("Storefront");
  const cart = useCart();
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<
    "not_available" | "configuration" | "unavailable" | null
  >(null);
  const [selectedVariantId, setSelectedVariantId] = useState(
    data.variants[0]?.id ?? "",
  );
  const selectedVariant = data.variants.find(
    (variant) => variant.id === selectedVariantId,
  );
  const variants = data.variants;
  const canAddSelectedVariant = Boolean(
    cart.hydrated &&
      data.product.canPurchase &&
      !data.product.fragranceLocked &&
      selectedVariant?.inStock,
  );
  const offers = variants.flatMap((variant) =>
    variant.pricePiasters === null
      ? []
      : [
          {
            "@type": "Offer",
            price: piastersAsDecimal(variant.pricePiasters),
            priceCurrency: "EGP",
          },
        ],
  );
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Product",
    name: data.product.name,
    ...(data.product.description
      ? { description: data.product.description }
      : {}),
    ...(data.gallery.length > 0
      ? { image: data.gallery.map((image) => image.url) }
      : {}),
    ...(data.product.showPrices && offers.length > 0 ? { offers } : {}),
  }).replace(/</g, "\\u003c");

  return (
    <Container>
      <main className="product-detail">
        <script type="application/ld+json">{jsonLd}</script>
        <div className="product-detail__gallery">
          {data.gallery.map((image, index) => (
            <figure key={`${image.url}:${index}`}>
              <Image
                src={image.url}
                alt={image.alt}
                width={1200}
                height={1500}
                priority={index === 0}
                unoptimized
              />
            </figure>
          ))}
        </div>

        <div className="product-detail__content">
          <h1 className="product-detail__title">{data.product.name}</h1>
          {data.product.description && (
            <p className="product-detail__description">
              {data.product.description}
            </p>
          )}

          {data.product.department === "fragrance" &&
            data.product.fragranceLocked && (
              <p className="product-detail__preview" role="status">
                {translate("previewNotice")}
              </p>
            )}

          {data.product.fragranceLocked && (
            <FragranceWaitlistForm locale={locale} />
          )}

          {variants.length > 0 && (
            <fieldset className="product-variants">
              <legend>{translate("variantsLabel")}</legend>
              <div className="product-variants__options">
                {variants.map((variant, index) => {
                  const parts = [
                    variant.sizeLabel
                      ? `${translate("sizeLabel")}: ${variant.sizeLabel}`
                      : null,
                    variant.volumeMl !== null
                      ? `${translate("volumeLabel")}: ${formatVolume(
                          variant.volumeMl,
                          locale,
                        )}`
                      : null,
                    variant.color
                      ? `${translate("colorLabel")}: ${variant.color}`
                      : null,
                  ].filter((part): part is string => part !== null);

                  return (
                    <button
                      aria-pressed={variant.id === selectedVariantId}
                      className="product-variant-option"
                      key={variant.id}
                      onClick={() => setSelectedVariantId(variant.id)}
                      type="button"
                    >
                      {parts.length > 0
                        ? parts.join(" · ")
                        : translate("variantOption", {
                            number: index + 1,
                          })}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {data.product.showPrices &&
            selectedVariant?.pricePiasters !== null &&
            selectedVariant?.pricePiasters !== undefined && (
              <p className="product-detail__price">
                {formatPiasters(selectedVariant.pricePiasters, locale)}
              </p>
            )}

          {canAddSelectedVariant && selectedVariant && (
            <button
              className="ui-button ui-button--primary product-detail__add"
              disabled={adding}
              onClick={async () => {
                setAdding(true);
                setAddError(null);
                const result = await cart.addLine(selectedVariant.id);
                if (!result.ok) {
                  setAddError(
                    result.reason === "not_available"
                      ? "not_available"
                      : result.reason,
                  );
                }
                setAdding(false);
              }}
              type="button"
            >
              {adding
                ? translate("addingToCart")
                : translate("addToCart")}
            </button>
          )}
          {selectedVariant?.inStock === false &&
            data.product.canPurchase &&
            !data.product.fragranceLocked && (
              <p className="product-detail__availability" role="status">
                {translate("productOutOfStock")}
              </p>
            )}
          {selectedVariant?.inStock === null && cart.hydrated && (
            <p className="product-detail__availability" role="status">
              {translate("cartServiceUnavailable")}
            </p>
          )}
          {addError && (
            <p
              aria-live="polite"
              className="product-detail__availability"
              role="status"
            >
              {addError === "configuration"
                ? translate("addToCartConfigurationError")
                : addError === "not_available"
                  ? translate("addToCartUnavailable")
                  : translate("cartQuoteError")}
            </p>
          )}

          <ProductFacts
            details={data.product.details}
            locale={locale}
            selectedSize={selectedVariant?.sizeLabel ?? null}
          />
        </div>
      </main>
    </Container>
  );
}
