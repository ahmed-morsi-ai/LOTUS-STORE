"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import type { MediaAsset } from "@/modules/admin/media-contract";
import type {
  ProductAiSaveInput,
  ProductAiTaxonomyOption,
} from "@/modules/admin/ai/product-ai-contract";
import {
  generateProductAiDraftAction,
  saveProductAiDraftAction,
} from "@/modules/admin/ai/product-ai-actions";
import { MediaAssetPicker } from "@/components/admin/media-asset-picker";

type ReviewDraft = ProductAiSaveInput["draft"];
type ReviewVariant = ReviewDraft["variants"][number];
type ProductAiTranslate = (
  key: string,
  values?: Record<string, string | number>,
) => string;
type ReviewTextField =
  | "slug"
  | "title_ar"
  | "title_en"
  | "description_ar"
  | "description_en"
  | "fabric_details_ar"
  | "fabric_details_en"
  | "care_instructions_ar"
  | "care_instructions_en"
  | "fit_note_ar"
  | "fit_note_en"
  | "origin_ar"
  | "origin_en"
  | "model_info_ar"
  | "model_info_en"
  | "image_alt_ar"
  | "image_alt_en";
type FragranceTextField =
  | "concentration_ar"
  | "concentration_en"
  | "usage_ar"
  | "usage_en"
  | "ingredients_ar"
  | "ingredients_en"
  | "warnings_ar"
  | "warnings_en"
  | "shelf_life_ar"
  | "shelf_life_en"
  | "manufacturer_label_ar"
  | "manufacturer_label_en";

type TaxonomyOption = ProductAiTaxonomyOption;

const promptExamples = ["examplePromptAr", "examplePromptEn"] as const;
const systemWarningCodes: ReadonlySet<string> = new Set([
  "price_needs_confirmation",
  "stock_needs_confirmation",
  "cost_needs_confirmation",
  "compare_at_not_saved",
  "price_unknown",
  "stock_unknown",
  "cost_unknown",
  "measurements_need_confirmation",
  "measurements_unknown",
  "fragrance_compliance_required",
  "image_alt_not_saved",
]);
const bilingualFields = [
  ["title_ar", "title_en"],
  ["description_ar", "description_en"],
  ["fabric_details_ar", "fabric_details_en"],
  ["care_instructions_ar", "care_instructions_en"],
  ["fit_note_ar", "fit_note_en"],
  ["origin_ar", "origin_en"],
  ["model_info_ar", "model_info_en"],
  ["image_alt_ar", "image_alt_en"],
] as const satisfies readonly (readonly [ReviewTextField, ReviewTextField])[];

function formatEgp(value: string | null | undefined, currency: string) {
  const normalized = value?.trim();
  if (!normalized || !/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return null;
  }
  const [whole, fraction = ""] = normalized.split(".");
  return `${BigInt(whole).toString()}.${fraction.padEnd(2, "0")} ${currency}`;
}

function isPositiveEgp(value: string | null) {
  if (!value || !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) {
    return false;
  }
  const [whole, fraction = ""] = value.trim().split(".");
  return (
    BigInt(whole) * BigInt(100) +
      BigInt((fraction + "00").slice(0, 2)) >
    BigInt(0)
  );
}

export function ProductAiStudio({
  locale,
  canEditUnitCosts,
  fragranceLocked,
}: Readonly<{
  locale: AdminLocale;
  canEditUnitCosts: boolean;
  fragranceLocked: boolean;
}>) {
  const translate = useTranslations("Admin.ProductAI");
  const [images, setImages] = useState<Array<MediaAsset | null>>([null]);
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState<ReviewDraft | null>(null);
  const [fragranceDetails, setFragranceDetails] =
    useState<ProductAiSaveInput["fragranceDetails"]>({});
  const [categories, setCategories] = useState<TaxonomyOption[]>([]);
  const [collections, setCollections] = useState<TaxonomyOption[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [measurementsJson, setMeasurementsJson] = useState("");
  const [includePrimaryAlt, setIncludePrimaryAlt] = useState(false);
  const [previewLocale, setPreviewLocale] = useState<AdminLocale>(locale);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [partialProductId, setPartialProductId] = useState<string | null>(null);

  const primaryImage = images.find((image) => image !== null) ?? null;
  const selectedCategory = useMemo(
    () => categories.find((category) => categoryIds.includes(category.id)),
    [categories, categoryIds],
  );
  const firstPricedVariant = draft?.variants.find(
    (variant) => variant.price_egp_string?.trim(),
  );

  function updateTextField(field: ReviewTextField, value: string) {
    setDraft((current) =>
      current ? { ...current, [field]: value } : current,
    );
  }

  function updateVariantText(
    index: number,
    field:
      | "sku_suggestion"
      | "color_ar"
      | "color_en"
      | "size"
      | "volume_ml"
      | "price_egp_string"
      | "compare_at_egp_string"
      | "unit_cost_egp_string",
    value: string,
  ) {
    setDraft((current) => {
      if (!current) return current;
      const variants = current.variants.map((variant, variantIndex) =>
        variantIndex === index
          ? { ...variant, [field]: value === "" ? null : value }
          : variant,
      );
      return { ...current, variants };
    });
  }

  function updateVariantStock(index: number, value: string) {
    setDraft((current) => {
      if (!current) return current;
      const variants = current.variants.map((variant, variantIndex) => {
        if (variantIndex !== index) return variant;
        const stock = value === "" ? null : Number(value);
        return {
          ...variant,
          stock_qty:
            stock !== null && Number.isSafeInteger(stock) && stock >= 0
              ? stock
              : null,
        };
      });
      return { ...current, variants };
    });
  }

  function toggleId(
    selected: string[],
    setSelected: (next: string[]) => void,
    id: string,
  ) {
    setSelected(
      selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id],
    );
  }

  async function generate() {
    setBusy(true);
    setMessage("");
    setPartialProductId(null);
    const mediaAssetIds = images.flatMap((image) => (image ? [image.id] : []));
    const result = await generateProductAiDraftAction({
      locale,
      prompt,
      mediaAssetIds,
    });
    setBusy(false);
    if (!result.ok) {
      if (result.code === "missing_api_key") {
        setMessage(
          result.requiredEnv
            ? translate("missingApiKey", { variable: result.requiredEnv })
            : translate("error_unavailable"),
        );
      } else {
        setMessage(translate(`error_${result.code}`));
      }
      return;
    }

    const reviewDraft: ReviewDraft = {
      ...result.draft,
      variants: result.draft.variants.map((variant) => ({
        ...variant,
        volume_ml: null,
      })),
    };
    setDraft(reviewDraft);
    setFragranceDetails({});
    setCategories(result.categories);
    setCollections(result.collections);
    setCategoryIds(result.draft.suggested_category_ids);
    setCollectionIds(result.draft.suggested_collection_ids);
    setMeasurementsJson(
      result.draft.measurements_cm
        ? JSON.stringify(result.draft.measurements_cm, null, 2)
        : "",
    );
    setMessage(translate("generated"));
  }

  function addVariant() {
    setDraft((current) =>
      current
        ? {
            ...current,
            variants: [
              ...current.variants,
              {
                sku_suggestion: null,
                color_ar: null,
                color_en: null,
                size: null,
                volume_ml: null,
                price_egp_string: null,
                compare_at_egp_string: null,
                stock_qty: null,
                unit_cost_egp_string: null,
              },
            ],
          }
        : current,
    );
  }

  function removeVariant(index: number) {
    if (!window.confirm(translate("confirmRemoveVariant"))) {
      return;
    }
    setDraft((current) =>
      current
        ? {
            ...current,
            variants: current.variants.filter(
              (_, variantIndex) => variantIndex !== index,
            ),
          }
        : current,
    );
  }

  function updateFragranceText(field: FragranceTextField, value: string) {
    setFragranceDetails((current) => ({
      ...current,
      [field]: value.trim() ? value : null,
    }));
  }

  function updateFragranceNote(
    tier: "top" | "middle" | "base",
    language: "ar" | "en",
    value: string,
  ) {
    const noteLines = value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    setFragranceDetails((current) => {
      const currentTier = current.notes?.[tier] ?? { ar: [], en: [] };
      return {
        ...current,
        notes: {
          ...current.notes,
          [tier]: { ...currentTier, [language]: noteLines },
        },
      };
    });
  }

  async function save(publish: boolean) {
    if (!draft) return;
    setBusy(true);
    setMessage("");
    setPartialProductId(null);
    const result = await saveProductAiDraftAction({
      locale,
      draft,
      fragranceDetails,
      mediaAssetIds: images.flatMap((image) => (image ? [image.id] : [])),
      categoryIds,
      collectionIds,
      measurementsJson:
        draft.product_type === "fashion" && measurementsJson.trim()
          ? measurementsJson
          : null,
      updatePrimaryImageAlt: includePrimaryAlt,
      publish,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      if (result.code === "partial") {
        setPartialProductId(result.productId);
      }
    }
  }

  return (
    <section className="admin-product-ai">
      <header className="admin-page-heading">
        <div>
          <h1>{translate("title")}</h1>
          <p>{translate("description")}</p>
        </div>
      </header>

      <section className="admin-product-ai__card" aria-labelledby="ai-input-title">
        <div className="admin-product-section__heading">
          <h2 id="ai-input-title">{translate("inputTitle")}</h2>
          <p>{translate("inputDescription")}</p>
        </div>
        <div className="admin-product-ai__image-slots">
          {images.map((image, index) => (
            <div className="admin-product-ai__image-slot" key={index}>
              <MediaAssetPicker
                locale={locale}
                value={image?.id ?? null}
                selectedAsset={image}
                onChange={(asset) => {
                  if (
                    asset &&
                    images.some(
                      (item, itemIndex) =>
                        itemIndex !== index && item?.id === asset.id,
                    )
                  ) {
                    setMessage(translate("duplicateImage"));
                    return;
                  }
                  setImages((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index ? asset : item,
                    ),
                  );
                }}
              />
              {images.length > 1 && (
                <button
                  type="button"
                  className="admin-button admin-button--secondary"
                  onClick={() =>
                    window.confirm(translate("confirmRemoveImage")) &&
                    setImages((current) =>
                      current.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                >
                  {translate("removeImage")}
                </button>
              )}
            </div>
          ))}
        </div>
        {images.length < 4 && (
          <button
            type="button"
            className="admin-button admin-button--secondary admin-product-ai__compact"
            onClick={() => setImages((current) => [...current, null])}
          >
            {translate("addImage")}
          </button>
        )}
        <p className="admin-product-field-hint">{translate("imageLimit")}</p>

        <label className="admin-product-ai__prompt">
          {translate("promptLabel")}
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={4000}
            rows={5}
            dir={locale === "ar" ? "rtl" : "ltr"}
          />
        </label>
        <div className="admin-product-ai__examples">
          {promptExamples.map((key) => (
            <button
              type="button"
              className="admin-button admin-button--secondary"
              key={key}
              onClick={() => setPrompt(translate(key))}
            >
              {translate(key)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="admin-button admin-product-ai__compact"
          disabled={busy || !prompt.trim() || images.every((image) => !image)}
          onClick={() => void generate()}
        >
          {busy ? translate("generating") : translate("generate")}
        </button>
      </section>

      {message && (
        <div className="admin-product-ai__message" role="status" aria-live="polite">
          <p>{message}</p>
          {partialProductId && (
            <a href={`/${locale}/admin/products/${partialProductId}`}>
              {translate("openPartialProduct")}
            </a>
          )}
        </div>
      )}

      {draft && (
        <section
          className="admin-product-ai__review"
          aria-labelledby="ai-review-title"
        >
          <div className="admin-product-section__heading">
            <h2 id="ai-review-title">{translate("reviewTitle")}</h2>
            <p>{translate("reviewDescription")}</p>
          </div>

          <article className="admin-product-ai__preview">
            <div className="admin-product-ai__preview-heading">
              <h3>{translate("previewTitle")}</h3>
              <div role="group" aria-label={translate("previewLanguage")}>
                {(["ar", "en"] as const).map((previewLanguage) => (
                  <button
                    type="button"
                    className="admin-button admin-button--secondary"
                    aria-pressed={previewLocale === previewLanguage}
                    key={previewLanguage}
                    onClick={() => setPreviewLocale(previewLanguage)}
                  >
                    {translate(previewLanguage)}
                  </button>
                ))}
              </div>
            </div>
            <div className="admin-product-ai__preview-card">
              {primaryImage && (
                <Image
                  src={primaryImage.publicUrl}
                  alt={
                    previewLocale === "ar"
                      ? draft.image_alt_ar
                      : draft.image_alt_en
                  }
                  width={480}
                  height={400}
                  unoptimized
                />
              )}
              <div>
                <span className="admin-product-ai__badge">
                  {selectedCategory
                    ? previewLocale === "ar"
                      ? selectedCategory.name_ar
                      : selectedCategory.name_en
                    : translate("noCategory")}
                </span>
                {draft.product_type === "fragrance" && (
                  <span className="admin-product-ai__badge admin-product-ai__badge--lock">
                    {translate("fragranceBadge")}
                  </span>
                )}
                <h4>
                  {previewLocale === "ar" ? draft.title_ar : draft.title_en}
                </h4>
                <p>
                  {previewLocale === "ar"
                    ? draft.description_ar
                    : draft.description_en}
                </p>
                <strong>
                  {formatEgp(
                    firstPricedVariant?.price_egp_string,
                    translate("currency"),
                  ) ?? translate("priceUnknown")}
                </strong>
              </div>
            </div>
          </article>

          {draft.product_type === "fragrance" && (
            <p className="admin-product-ai__warning" role="note">
              {fragranceLocked
                ? translate("fragranceLocked")
                : translate("fragranceCompliance")}
            </p>
          )}

          {draft.missing_info_warnings.length > 0 && (
            <section className="admin-product-ai__warnings" aria-label={translate("warningsTitle")}>
              <h3>{translate("warningsTitle")}</h3>
              <ul>
                {draft.missing_info_warnings.map((warning, index) => (
                  <li key={`${warning}-${index}`}>
                    {systemWarningCodes.has(warning)
                      ? translate(`warning_${warning}`)
                      : warning}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="admin-product-ai__editor">
            <div className="admin-product-ai__field">
              <label>
                {translate("productType")}
                <select
                  value={draft.product_type}
                  onChange={(event) => {
                    const productType = event.target.value;
                    if (productType === "fashion" || productType === "fragrance") {
                      setDraft((current) =>
                        current
                          ? { ...current, product_type: productType }
                          : current,
                      );
                    }
                  }}
                >
                  <option value="fashion">{translate("fashion")}</option>
                  <option value="fragrance">{translate("fragrance")}</option>
                </select>
              </label>
              <label>
                {translate("slug")}
                <input
                  value={draft.slug}
                  maxLength={160}
                  dir="ltr"
                  onChange={(event) => updateTextField("slug", event.target.value)}
                />
              </label>
            </div>

            {bilingualFields.map(([arabicField, englishField]) => (
              draft.product_type === "fashion" ||
              ![
                "fabric_details_ar",
                "care_instructions_ar",
                "fit_note_ar",
                "model_info_ar",
              ].includes(arabicField) ? (
              <div
                className="admin-product-ai__field admin-product-ai__field--pair"
                key={`${arabicField}-${englishField}`}
              >
                {([arabicField, englishField] as const).map((field) => {
                  const multiline =
                    field === "description_ar" ||
                    field === "description_en" ||
                    field === "care_instructions_ar" ||
                    field === "care_instructions_en" ||
                    field === "fit_note_ar" ||
                    field === "fit_note_en" ||
                    field === "model_info_ar" ||
                    field === "model_info_en";
                  return (
                    <label key={field}>
                      {translate(`field_${field}`)}
                      {multiline ? (
                        <textarea
                          value={draft[field] ?? ""}
                          maxLength={10000}
                          rows={field.startsWith("description") ? 5 : 3}
                          dir={field.endsWith("_ar") ? "rtl" : "ltr"}
                          onChange={(event) =>
                            updateTextField(field, event.target.value)
                          }
                        />
                      ) : (
                        <input
                          value={draft[field] ?? ""}
                          maxLength={field.startsWith("image_alt") ? 500 : 4000}
                          dir={field.endsWith("_ar") ? "rtl" : "ltr"}
                          onChange={(event) =>
                            updateTextField(field, event.target.value)
                          }
                        />
                      )}
                    </label>
                  );
                })}
              </div>
              ) : null
            ))}

            <fieldset className="admin-product-ai__taxonomy">
              <legend>{translate("categories")}</legend>
              {categories.length === 0 ? (
                <p>{translate("noCategories")}</p>
              ) : (
                <div className="admin-product-options">
                  {categories.map((category) => (
                    <label key={category.id}>
                      <input
                        type="checkbox"
                        checked={categoryIds.includes(category.id)}
                        onChange={() =>
                          toggleId(categoryIds, setCategoryIds, category.id)
                        }
                      />
                      {locale === "ar" ? category.name_ar : category.name_en}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            <fieldset className="admin-product-ai__taxonomy">
              <legend>{translate("collections")}</legend>
              {collections.length === 0 ? (
                <p>{translate("noCollections")}</p>
              ) : (
                <div className="admin-product-options">
                  {collections.map((collection) => (
                    <label key={collection.id}>
                      <input
                        type="checkbox"
                        checked={collectionIds.includes(collection.id)}
                        onChange={() =>
                          toggleId(
                            collectionIds,
                            setCollectionIds,
                            collection.id,
                          )
                        }
                      />
                      {locale === "ar"
                        ? collection.name_ar
                        : collection.name_en}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            {draft.product_type === "fashion" && (
              <label className="admin-product-ai__json-field">
                {translate("measurements")}
                <textarea
                  value={measurementsJson}
                  rows={7}
                  spellCheck={false}
                  dir="ltr"
                  onChange={(event) => {
                    const value = event.target.value;
                    setMeasurementsJson(value);
                    if (!value.trim()) {
                      setDraft((current) =>
                        current ? { ...current, measurements_cm: null } : current,
                      );
                    }
                  }}
                />
                <small>{translate("measurementsHint")}</small>
              </label>
            )}

            {draft.product_type === "fragrance" && (
              <section className="admin-product-ai__fragrance">
                <h3>{translate("fragranceDetails")}</h3>
                <div className="admin-product-ai__field--pair">
                  {([
                    ["concentration_ar", "concentration_en"],
                    ["usage_ar", "usage_en"],
                    ["ingredients_ar", "ingredients_en"],
                    ["warnings_ar", "warnings_en"],
                    ["shelf_life_ar", "shelf_life_en"],
                    ["manufacturer_label_ar", "manufacturer_label_en"],
                  ] as const).map(([fieldAr, fieldEn]) => (
                    <div
                      className="admin-product-ai__field admin-product-ai__field--pair"
                      key={`${fieldAr}-${fieldEn}`}
                    >
                      {([fieldAr, fieldEn] as const).map((field) => (
                        <label key={field}>
                          {translate(`field_${field}`)}
                          <textarea
                            value={fragranceDetails[field] ?? ""}
                            maxLength={4000}
                            rows={3}
                            dir={field.endsWith("_ar") ? "rtl" : "ltr"}
                            onChange={(event) =>
                              updateFragranceText(field, event.target.value)
                            }
                          />
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="admin-product-ai__field--pair">
                  {(["top", "middle", "base"] as const).map((tier) => (
                    <div
                      className="admin-product-ai__field admin-product-ai__field--pair"
                      key={tier}
                    >
                      {(["ar", "en"] as const).map((language) => (
                        <label key={language}>
                          {translate(`notes_${tier}_${language}`)}
                          <textarea
                            value={
                              fragranceDetails.notes?.[tier]?.[language].join(
                                "\n",
                              ) ?? ""
                            }
                            maxLength={4000}
                            rows={3}
                            dir={language === "ar" ? "rtl" : "ltr"}
                            onChange={(event) =>
                              updateFragranceNote(
                                tier,
                                language,
                                event.target.value,
                              )
                            }
                          />
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <fieldset className="admin-product-ai__variants">
              <legend>{translate("variants")}</legend>
              {draft.variants.map((variant, index) => (
                <VariantEditor
                  key={index}
                  variant={variant}
                  index={index}
                  isFashion={draft.product_type === "fashion"}
                  canEditUnitCosts={canEditUnitCosts}
                  translate={translate}
                  updateText={updateVariantText}
                  updateStock={updateVariantStock}
                  remove={removeVariant}
                />
              ))}
              <button
                type="button"
                className="admin-button admin-button--secondary admin-product-ai__compact"
                onClick={addVariant}
              >
                {translate("addVariant")}
              </button>
              <p className="admin-product-field-hint">
                {translate("compareAtNotPersisted")}
              </p>
            </fieldset>

            <label className="admin-product-ai__consent">
              <input
                type="checkbox"
                checked={includePrimaryAlt}
                onChange={(event) => setIncludePrimaryAlt(event.target.checked)}
              />
              {translate("updatePrimaryAlt")}
            </label>
            <p className="admin-product-field-hint">
              {translate("sharedAltNotice")}
            </p>
          </div>

          <div className="admin-product-ai__actions">
            <button
              type="button"
              className="admin-button"
              disabled={busy || images.every((image) => !image)}
              onClick={() => void save(false)}
            >
              {busy ? translate("saving") : translate("saveDraft")}
            </button>
            <button
              type="button"
              className="admin-button admin-button--secondary"
              disabled={
                busy ||
                images.every((image) => !image) ||
                (draft.product_type === "fragrance" && fragranceLocked) ||
                !draft.variants.some((variant) =>
                  isPositiveEgp(variant.price_egp_string),
                )
              }
              onClick={() => void save(true)}
            >
              {translate("savePublish")}
            </button>
          </div>
        </section>
      )}
    </section>
  );
}

function VariantEditor({
  variant,
  index,
  isFashion,
  canEditUnitCosts,
  translate,
  updateText,
  updateStock,
  remove,
}: Readonly<{
  variant: ReviewVariant;
  index: number;
  isFashion: boolean;
  canEditUnitCosts: boolean;
  translate: ProductAiTranslate;
  updateText: (
    index: number,
    field:
      | "sku_suggestion"
      | "color_ar"
      | "color_en"
      | "size"
      | "volume_ml"
      | "price_egp_string"
      | "compare_at_egp_string"
      | "unit_cost_egp_string",
    value: string,
  ) => void;
  updateStock: (index: number, value: string) => void;
  remove: (index: number) => void;
}>) {
  const fields: ReadonlyArray<
    Readonly<{
      name:
        | "sku_suggestion"
        | "color_ar"
        | "color_en"
        | "size"
        | "volume_ml"
        | "price_egp_string"
        | "compare_at_egp_string"
        | "unit_cost_egp_string";
      label: string;
      value: string | null;
      direction?: "ltr" | "rtl";
      inputMode?: "decimal" | "text";
    }>
  > = [
    {
      name: "sku_suggestion",
      label: "sku",
      value: variant.sku_suggestion,
      direction: "ltr",
    },
    {
      name: "color_ar",
      label: "colorAr",
      value: variant.color_ar,
    },
    {
      name: "color_en",
      label: "colorEn",
      value: variant.color_en,
      direction: "ltr",
    },
    {
      name: isFashion ? "size" : "volume_ml",
      label: isFashion ? "size" : "volumeMl",
      value: isFashion ? variant.size : variant.volume_ml,
      direction: "ltr",
    },
    {
      name: "price_egp_string",
      label: "price",
      value: variant.price_egp_string,
      direction: "ltr",
      inputMode: "decimal",
    },
    {
      name: "compare_at_egp_string",
      label: "compareAtPrice",
      value: variant.compare_at_egp_string,
      direction: "ltr",
      inputMode: "decimal",
    },
    ...(canEditUnitCosts
      ? [
          {
            name: "unit_cost_egp_string" as const,
            label: "unitCost",
            value: variant.unit_cost_egp_string,
            direction: "ltr" as const,
            inputMode: "decimal" as const,
          },
        ]
      : []),
  ];

  return (
    <article className="admin-product-ai__variant">
      <div className="admin-product-ai__variant-heading">
        <h3>{translate("variantNumber", { number: index + 1 })}</h3>
        <button
          type="button"
          className="admin-button admin-button--secondary"
          onClick={() => remove(index)}
        >
          {translate("removeVariant")}
        </button>
      </div>
      <div className="admin-product-ai__variant-fields">
        {fields.map((field) => (
          <label key={field.name}>
            {translate(field.label)}
            <input
              value={field.value ?? ""}
              maxLength={field.name === "sku_suggestion" ? 100 : 4000}
              dir={field.direction ?? (field.name === "color_ar" ? "rtl" : "ltr")}
              inputMode={field.inputMode}
              onChange={(event) =>
                updateText(index, field.name, event.target.value)
              }
            />
          </label>
        ))}
        <label>
          {translate("stock")}
          <input
            type="number"
            min="0"
            max="2147483647"
            step="1"
            value={variant.stock_qty ?? ""}
            dir="ltr"
            onChange={(event) => updateStock(index, event.target.value)}
          />
        </label>
      </div>
    </article>
  );
}
