"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import type {
  AdminInventoryItem,
  AdminProductVariant,
  ProductType,
} from "@/modules/admin/product-contract";
import {
  adjustProductInventoryAction,
  saveProductVariantAction,
  toggleProductVariantAction,
} from "@/modules/admin/product-actions";
import { formatPiastersAsEgp } from "@/modules/admin/money";

function attributeText(variant: AdminProductVariant, key: string) {
  const value = variant.attributes[key];
  return typeof value === "string" ? value : "";
}

function inventoryFor(
  inventory: readonly AdminInventoryItem[],
  variantId: string,
) {
  return inventory.find((item) => item.variant_id === variantId) ?? null;
}

export function ProductVariantsManager({
  locale,
  productId,
  productType,
  variants,
  inventory,
}: Readonly<{
  locale: AdminLocale;
  productId: string;
  productType: ProductType;
  variants: AdminProductVariant[];
  inventory: AdminInventoryItem[];
}>) {
  const translate = useTranslations("Admin.Products");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function saveVariant(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await saveProductVariantAction(formData);
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("variantSaved"));
    router.refresh();
  }

  async function adjustInventory(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await adjustProductInventoryAction({
      locale,
      variantId: String(formData.get("variant_id") ?? ""),
      onHandDelta: String(formData.get("on_hand_delta") ?? ""),
      reason: String(formData.get("reason") ?? ""),
      reference: String(formData.get("reference") ?? ""),
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("inventoryAdjusted"));
    router.refresh();
  }

  async function setActive(variantId: string, isActive: boolean) {
    setBusy(true);
    setMessage("");
    const result = await toggleProductVariantAction(
      locale,
      variantId,
      isActive,
    );
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("variantSaved"));
    router.refresh();
  }

  return (
    <section className="admin-product-section admin-product-variants">
      <header className="admin-product-section__heading">
        <h2>{translate("variantsTitle")}</h2>
        <p>{translate("variantsDescription")}</p>
      </header>
      {variants.length === 0 && (
        <p className="admin-empty-state">{translate("noVariants")}</p>
      )}
      {variants.map((variant) => {
        const stock = inventoryFor(inventory, variant.id);
        const variantFormId = `variant-form-${variant.id}`;
        return (
          <article className="admin-product-variant" key={variant.id}>
            <form
              id={variantFormId}
              className="admin-entity-form admin-product-variant__form"
              action={saveVariant}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="product_id" value={productId} />
              <input type="hidden" name="variant_id" value={variant.id} />
              <label>
                {translate("sku")}
                <input
                  name="sku"
                  defaultValue={variant.sku}
                  required
                  maxLength={100}
                />
              </label>
              {productType === "fashion" ? (
                <label>
                  {translate("size")}
                  <input
                    name="size_label"
                    defaultValue={variant.size_label ?? ""}
                    maxLength={80}
                  />
                </label>
              ) : (
                <label>
                  {translate("volumeMl")}
                  <input
                    name="volume_ml"
                    type="number"
                    min="0.01"
                    max="10000"
                    step="0.01"
                    defaultValue={variant.volume_ml ?? ""}
                    required
                  />
                </label>
              )}
              <label>
                {translate("priceEgp")}
                <input
                  name="price_egp"
                  inputMode="decimal"
                  defaultValue={formatPiastersAsEgp(variant.price_piasters)}
                  required
                />
              </label>
              <label>
                {translate("colorAr")}
                <input
                  name="color_ar"
                  defaultValue={attributeText(variant, "color_ar")}
                  maxLength={120}
                />
              </label>
              <label>
                {translate("colorEn")}
                <input
                  name="color_en"
                  defaultValue={attributeText(variant, "color_en")}
                  maxLength={120}
                />
              </label>
              <label>
                {translate("variantStatus")}
                <select
                  name="is_active"
                  defaultValue={variant.is_active ? "true" : "false"}
                >
                  <option value="true">{translate("active")}</option>
                  <option value="false">{translate("inactive")}</option>
                </select>
              </label>
            </form>
            <div className="admin-form-actions">
              <button
                className="admin-button"
                type="submit"
                form={variantFormId}
                disabled={busy}
              >
                {translate("saveVariant")}
              </button>
              <button
                className="admin-button admin-button--secondary"
                type="button"
                disabled={busy}
                onClick={() => void setActive(variant.id, !variant.is_active)}
              >
                {translate(variant.is_active ? "deactivateVariant" : "activateVariant")}
              </button>
            </div>
            {stock ? (
              <div className="admin-product-stock">
                <p>
                  {translate("stockOnHand")}: {stock.on_hand}
                  {" · "}
                  {translate("stockReserved")}: {stock.reserved}
                  {" · "}
                  {translate("stockAvailable")}: {stock.on_hand - stock.reserved}
                </p>
                <form className="admin-entity-form" action={adjustInventory}>
                  <input type="hidden" name="variant_id" value={variant.id} />
                  <label>
                    {translate("stockDelta")}
                    <input
                      name="on_hand_delta"
                      type="number"
                      min={stock.reserved - stock.on_hand}
                      max="2147483647"
                      step="1"
                      required
                    />
                  </label>
                  <label>
                    {translate("adjustmentReason")}
                    <input name="reason" maxLength={120} required />
                  </label>
                  <label>
                    {translate("adjustmentReference")}
                    <input name="reference" maxLength={240} />
                  </label>
                  <button className="admin-button" type="submit" disabled={busy}>
                    {translate("adjustStock")}
                  </button>
                </form>
              </div>
            ) : (
              <p className="admin-form-message" role="status">
                {translate("inventoryUnavailable")}
              </p>
            )}
          </article>
        );
      })}
      <article className="admin-product-variant admin-product-variant--new">
        <h3>{translate("addVariant")}</h3>
        <form
          id={`variant-form-new-${productId}`}
          className="admin-entity-form"
          action={saveVariant}
        >
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="product_id" value={productId} />
          <input type="hidden" name="variant_id" value="" />
          <label>
            {translate("sku")}
            <input name="sku" required maxLength={100} />
          </label>
          {productType === "fashion" ? (
            <label>
              {translate("size")}
              <input name="size_label" maxLength={80} />
            </label>
          ) : (
            <label>
              {translate("volumeMl")}
              <input
                name="volume_ml"
                type="number"
                min="0.01"
                max="10000"
                step="0.01"
                required
              />
            </label>
          )}
          <label>
            {translate("priceEgp")}
            <input name="price_egp" inputMode="decimal" required />
          </label>
          <label>
            {translate("colorAr")}
            <input name="color_ar" maxLength={120} />
          </label>
          <label>
            {translate("colorEn")}
            <input name="color_en" maxLength={120} />
          </label>
          <input type="hidden" name="is_active" value="true" />
        </form>
        <button
          className="admin-button"
          type="submit"
          form={`variant-form-new-${productId}`}
          disabled={busy}
        >
          {translate("addVariant")}
        </button>
      </article>
      {message && (
        <p className="admin-form-message" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </section>
  );
}
