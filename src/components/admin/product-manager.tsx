"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import type {
  AdminProduct,
  ProductDetails,
  ProductType,
} from "@/modules/admin/product-contract";
import type { ProductEditorData } from "@/modules/admin/products-data";
import type {
  OwnerCostLoadResult,
} from "@/modules/admin/product-costs";
import {
  archiveProductAction,
  deleteProductAction,
  saveProductAction,
  toggleProductStatusAction,
} from "@/modules/admin/product-actions";
import { ProductRelationsManager } from "@/components/admin/product-relations-manager";
import { ProductGalleryManager } from "@/components/admin/product-gallery-manager";
import { ProductVariantsManager } from "@/components/admin/product-variants-manager";
import { ProductCompliancePanel } from "@/components/admin/product-compliance-panel";
import { OwnerProductCostsPanel } from "@/components/admin/owner-product-costs-panel";

const MEASUREMENTS_JSON_EXAMPLE = JSON.stringify([
  {
    size: "M",
    measurements: [
      { label_ar: "الصدر", label_en: "Chest", value_cm: 96 },
    ],
  },
]);

type ProductManagerProps = Readonly<{
  locale: AdminLocale;
  data?: ProductEditorData;
  fragranceLocked?: boolean;
  ownerCosts?: OwnerCostLoadResult | null;
  owner?: boolean;
}>;

const fashionTextFields = [
  ["fabric_ar", "fabricAr"],
  ["fabric_en", "fabricEn"],
  ["care_ar", "careAr"],
  ["care_en", "careEn"],
  ["fit_note_ar", "fitNoteAr"],
  ["fit_note_en", "fitNoteEn"],
  ["origin_country_ar", "originCountryAr"],
  ["origin_country_en", "originCountryEn"],
  ["model_info_ar", "modelInfoAr"],
  ["model_info_en", "modelInfoEn"],
] as const;

const fragranceTextFields = [
  ["concentration_ar", "concentrationAr"],
  ["concentration_en", "concentrationEn"],
  ["usage_ar", "usageAr"],
  ["usage_en", "usageEn"],
  ["ingredients_ar", "ingredientsAr"],
  ["ingredients_en", "ingredientsEn"],
  ["warnings_ar", "warningsAr"],
  ["warnings_en", "warningsEn"],
  ["origin_country_ar", "originCountryAr"],
  ["origin_country_en", "originCountryEn"],
  ["shelf_life_ar", "shelfLifeAr"],
  ["shelf_life_en", "shelfLifeEn"],
  ["manufacturer_label_ar", "manufacturerLabelAr"],
  ["manufacturer_label_en", "manufacturerLabelEn"],
] as const;

function detailValue(details: ProductDetails | undefined, field: string) {
  const record: Record<string, unknown> = Object.assign({}, details ?? {});
  const value = record[field];
  return typeof value === "string" ? value : "";
}

function detailJsonValue(details: ProductDetails | undefined, field: string) {
  const record: Record<string, unknown> = Object.assign({}, details ?? {});
  const value = record[field];
  return value === undefined || value === null
    ? ""
    : JSON.stringify(value, null, 2) ?? "";
}

function noteValue(
  details: ProductDetails | undefined,
  tier: "top" | "middle" | "base",
  language: "ar" | "en",
) {
  if (details?.kind !== "fragrance") {
    return "";
  }
  return details.notes?.[tier]?.[language].join("\n") ?? "";
}

function ProductTextField({
  name,
  label,
  value,
  translate,
  multiline = false,
}: Readonly<{
  name: string;
  label: string;
  value: string;
  translate: (key: string) => string;
  multiline?: boolean;
}>) {
  return (
    <label>
      {translate(label)}
      {multiline ? (
        <textarea name={name} defaultValue={value} maxLength={4000} rows={3} />
      ) : (
        <input name={name} defaultValue={value} maxLength={4000} />
      )}
    </label>
  );
}

function ProductDetailFields({
  productType,
  details,
  translate,
  measurementsJsonPlaceholder,
}: Readonly<{
  productType: ProductType;
  details?: ProductDetails;
  translate: (key: string) => string;
  measurementsJsonPlaceholder: string;
}>) {
  return (
    <section
      className="admin-product-details"
      aria-labelledby="admin-product-details-heading"
    >
      <h2 id="admin-product-details-heading">
        {translate("productDetails")}
      </h2>
      <div className="admin-product-details__fields">
        {(productType === "fashion"
          ? fashionTextFields
          : fragranceTextFields
        ).map(([name, label]) => (
          <ProductTextField
            key={name}
            name={name}
            label={label}
            value={detailValue(details, name)}
            translate={translate}
            multiline={[
              "care_ar",
              "care_en",
              "fit_note_ar",
              "fit_note_en",
              "usage_ar",
              "usage_en",
              "ingredients_ar",
              "ingredients_en",
              "warnings_ar",
              "warnings_en",
            ].includes(name)}
          />
        ))}
        {productType === "fragrance" && (
          <div className="admin-product-notes">
            {(["top", "middle", "base"] as const).map((tier) => (
              <div className="admin-entity-description-row" key={tier}>
                <ProductTextField
                  name={`notes_${tier}_ar`}
                  label={`notes_${tier}_ar`}
                  value={noteValue(details, tier, "ar")}
                  translate={translate}
                  multiline
                />
                <ProductTextField
                  name={`notes_${tier}_en`}
                  label={`notes_${tier}_en`}
                  value={noteValue(details, tier, "en")}
                  translate={translate}
                  multiline
                />
              </div>
            ))}
          </div>
        )}
        {productType === "fashion" && (
          <label className="admin-product-details__json">
            {translate("measurementsJson")}
            <textarea
              name="measurements_cm"
              defaultValue={detailJsonValue(details, "measurements_cm")}
              placeholder={measurementsJsonPlaceholder}
              rows={5}
              spellCheck={false}
              dir="ltr"
            />
            <small className="admin-product-field-hint">
              {translate("measurementsJsonHint")}
            </small>
          </label>
        )}
        <label className="admin-product-details__json">
          {translate("customAttributesJson")}
          <textarea
            name="custom_attributes"
            defaultValue={detailJsonValue(details, "custom_attributes")}
            rows={5}
            spellCheck={false}
            dir="ltr"
          />
        </label>
      </div>
    </section>
  );
}

export function ProductManager({
  locale,
  data,
  fragranceLocked = false,
  ownerCosts = null,
  owner = false,
}: ProductManagerProps) {
  const translate = useTranslations("Admin.Products");
  const router = useRouter();
  const product: AdminProduct | undefined = data?.product;
  const [productType, setProductType] = useState<ProductType>(
    product?.product_type ?? "fashion",
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const formId = product ? `product-form-${product.id}` : "product-form-new";

  async function save(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await saveProductAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    if (!product) {
      if (!result.id) {
        setMessage(translate("error_unavailable"));
        return;
      }
      router.push(`/${locale}/admin/products/${result.id}`);
      return;
    }
    setMessage(translate("saveSuccess"));
    router.refresh();
  }

  async function toggleStatus() {
    if (!product) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await toggleProductStatusAction(locale, product.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("statusUpdated"));
    router.refresh();
  }

  async function archive() {
    if (!product || !window.confirm(translate("confirmArchive"))) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await archiveProductAction(locale, product.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("archiveSuccess"));
    router.refresh();
  }

  async function remove() {
    if (!product || !window.confirm(translate("confirmDelete"))) {
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await deleteProductAction(locale, product.id);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    router.push(`/${locale}/admin/products`);
  }

  const selectedDetails =
    data?.details.kind === productType ? data.details : undefined;

  return (
    <div className="admin-product-manager">
      {product?.product_type === "fragrance" && fragranceLocked && (
        <p className="admin-form-hint" role="status">
          {translate("fragranceLockedNotice")}
        </p>
      )}
      <form
        id={formId}
        className="admin-entity-form admin-product-form"
        action={save}
      >
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={product?.id ?? ""} />
        {product ? (
          <>
            <input
              type="hidden"
              name="product_type"
              value={product.product_type}
            />
            <p className="admin-product-type">
              {translate("productType")}: {translate(product.product_type)}
            </p>
          </>
        ) : (
          <label>
            {translate("productType")}
            <select
              name="product_type"
              value={productType}
              onChange={(event) =>
                setProductType(
                  event.target.value === "fragrance" ? "fragrance" : "fashion",
                )
              }
            >
              <option value="fashion">{translate("fashion")}</option>
              <option value="fragrance">{translate("fragrance")}</option>
            </select>
          </label>
        )}
        <label>
          {translate("slug")}
          <input
            name="slug"
            defaultValue={product?.slug ?? ""}
            required
            maxLength={160}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            autoComplete="off"
          />
        </label>
        <label>
          {translate("nameAr")}
          <input
            name="name_ar"
            defaultValue={product?.name_ar ?? ""}
            required
            maxLength={240}
          />
        </label>
        <label>
          {translate("nameEn")}
          <input
            name="name_en"
            defaultValue={product?.name_en ?? ""}
            required
            maxLength={240}
          />
        </label>
        <div className="admin-entity-description-row">
          <label>
            {translate("descriptionAr")}
            <textarea
              name="description_ar"
              defaultValue={product?.description_ar ?? ""}
              maxLength={10000}
              rows={4}
            />
          </label>
          <label>
            {translate("descriptionEn")}
            <textarea
              name="description_en"
              defaultValue={product?.description_en ?? ""}
              maxLength={10000}
              rows={4}
            />
          </label>
        </div>
        <ProductDetailFields
          productType={productType}
          details={selectedDetails}
          translate={translate}
          measurementsJsonPlaceholder={translate(
            "measurementsJsonPlaceholder",
            { example: MEASUREMENTS_JSON_EXAMPLE },
          )}
        />
        <label>
          {translate("status")}
          <select name="status" defaultValue={product?.status ?? "draft"}>
            <option value="draft">{translate("draft")}</option>
            <option value="published">{translate("published")}</option>
            <option value="archived">{translate("archived")}</option>
          </select>
        </label>
      </form>

      <div className="admin-form-actions admin-product-actions">
        <button
          className="admin-button"
          type="submit"
          form={formId}
          disabled={busy}
        >
          {translate(product ? "save" : "createProduct")}
        </button>
        {product && (
          <>
            <button
              className="admin-button admin-button--secondary"
              type="button"
              disabled={busy}
              onClick={() => void toggleStatus()}
            >
              {translate(
                product.status === "published" ? "unpublish" : "publish",
              )}
            </button>
            <button
              className="admin-button admin-button--secondary"
              type="button"
              disabled={busy}
              onClick={() => void archive()}
            >
              {translate("archive")}
            </button>
            {data?.variants.length === 0 && data.collectionIds.length === 0 && (
              <button
                className="admin-button admin-button--danger"
                type="button"
                disabled={busy}
                onClick={() => void remove()}
              >
                {translate("delete")}
              </button>
            )}
          </>
        )}
      </div>
      {message && (
        <p className="admin-form-message" role="status" aria-live="polite">
          {message}
        </p>
      )}

      {data && (
        <ProductGalleryManager
          locale={locale}
          productId={data.product.id}
          initialGallery={data.gallery}
        />
      )}

      {data && (
        <>
          <ProductRelationsManager locale={locale} data={data} />
          <ProductVariantsManager
            locale={locale}
            productId={data.product.id}
            productType={data.product.product_type}
            variants={data.variants}
            inventory={data.inventory}
          />
          {data.product.product_type === "fragrance" && (
            <ProductCompliancePanel
              locale={locale}
              productId={data.product.id}
              isPurchasable={data.isPurchasable}
              complianceStatus={data.complianceStatus}
              locked={fragranceLocked}
              owner={owner}
            />
          )}
          {owner && ownerCosts && (
            <OwnerProductCostsPanel
              locale={locale}
              variants={data.variants}
              costs={ownerCosts}
            />
          )}
        </>
      )}
    </div>
  );
}
