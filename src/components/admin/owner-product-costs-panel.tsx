"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import type { AdminProductVariant } from "@/modules/admin/product-contract";
import {
  saveOwnerVariantCostAction,
} from "@/modules/admin/product-actions";
import type { OwnerCostLoadResult } from "@/modules/admin/product-costs";

export function OwnerProductCostsPanel({
  locale,
  variants,
  costs,
}: Readonly<{
  locale: AdminLocale;
  variants: AdminProductVariant[];
  costs: OwnerCostLoadResult;
}>) {
  const translate = useTranslations("Admin.Products");
  const router = useRouter();
  const [busyVariant, setBusyVariant] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function saveCost(formData: FormData) {
    const variantId = String(formData.get("variant_id") ?? "");
    setBusyVariant(variantId);
    setMessage("");
    const result = await saveOwnerVariantCostAction(
      locale,
      variantId,
      String(formData.get("unit_cost_egp") ?? ""),
    );
    setBusyVariant(null);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("costSaved"));
    router.refresh();
  }

  return (
    <section className="admin-product-section admin-product-costs">
      <header className="admin-product-section__heading">
        <h2>{translate("internalCostsTitle")}</h2>
        <p>{translate("internalCostsDescription")}</p>
      </header>
      {costs.status === "error" ? (
        <p className="admin-error-state" role="alert">
          {translate("costLoadError")}
        </p>
      ) : (
        <>
          {variants.length === 0 && (
            <p className="admin-empty-state">{translate("noVariants")}</p>
          )}
          {variants.map((variant) => {
            const savedCost = costs.costs.find(
              (cost) => cost.variantId === variant.id,
            );
            return (
              <form
                className="admin-entity-form admin-product-costs__row"
                action={saveCost}
                key={variant.id}
              >
                <input type="hidden" name="variant_id" value={variant.id} />
                <span>{variant.sku}</span>
                <label>
                  {translate("unitCostEgp")}
                  <input
                    name="unit_cost_egp"
                    inputMode="decimal"
                    defaultValue={savedCost?.unitCostEgp ?? ""}
                    required
                  />
                </label>
                {!savedCost && (
                  <small className="admin-form-hint">
                    {translate("costNotRecorded")}
                  </small>
                )}
                <button
                  className="admin-button"
                  type="submit"
                  disabled={busyVariant === variant.id}
                >
                  {translate("saveCost")}
                </button>
              </form>
            );
          })}
        </>
      )}
      {message && (
        <p className="admin-form-message" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </section>
  );
}
