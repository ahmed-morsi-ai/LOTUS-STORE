"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import {
  recordFragranceComplianceAction,
  setProductPurchasableAction,
} from "@/modules/admin/product-actions";
import type { ComplianceStatus } from "@/modules/admin/product-contract";

export function ProductCompliancePanel({
  locale,
  productId,
  isPurchasable,
  complianceStatus,
  locked,
  owner,
}: Readonly<{
  locale: AdminLocale;
  productId: string;
  isPurchasable: boolean;
  complianceStatus: ComplianceStatus;
  locked: boolean;
  owner: boolean;
}>) {
  const translate = useTranslations("Admin.Products");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function recordCompliance(formData: FormData) {
    setBusy(true);
    setMessage("");
    const result = await recordFragranceComplianceAction({
      locale,
      productId,
      approved: String(formData.get("approved") ?? "false"),
      complianceReference: String(
        formData.get("compliance_reference") ?? "",
      ),
      confirmation: formData.get("confirmation") === "on" ? "true" : "false",
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("complianceSaved"));
    router.refresh();
  }

  async function setPurchasable(isPurchasableValue: boolean) {
    setBusy(true);
    setMessage("");
    const result = await setProductPurchasableAction({
      locale,
      productId,
      isPurchasable: String(isPurchasableValue),
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(translate(`error_${result.code}`));
      return;
    }
    setMessage(translate("purchasabilityUpdated"));
    router.refresh();
  }

  const canEnable =
    owner && !locked && complianceStatus === "approved" && !isPurchasable;

  return (
    <section className="admin-product-section admin-product-compliance">
      <header className="admin-product-section__heading">
        <h2>{translate("complianceTitle")}</h2>
        <p>{translate("complianceStatus")}: {translate(complianceStatus)}</p>
        <p>
          {translate("purchasability")}:{" "}
          {translate(isPurchasable ? "purchasable" : "notPurchasable")}
        </p>
      </header>
      {locked && (
        <p className="admin-form-hint" role="status">
          {translate("fragranceLockedNotice")}
        </p>
      )}
      {owner ? (
        <>
          <form className="admin-entity-form" action={recordCompliance}>
            <label>
              {translate("complianceDecision")}
              <select name="approved" defaultValue="false">
                <option value="false">{translate("rejected")}</option>
                <option value="true">{translate("approved")}</option>
              </select>
            </label>
            <label>
              {translate("complianceReference")}
              <input name="compliance_reference" maxLength={240} />
            </label>
            <label className="admin-product-confirmation">
              <input name="confirmation" type="checkbox" />
              <span>{translate("complianceConfirmation")}</span>
            </label>
            <button className="admin-button" type="submit" disabled={busy}>
              {translate("saveCompliance")}
            </button>
          </form>
          <div className="admin-form-actions">
            {isPurchasable && (
              <button
                className="admin-button admin-button--secondary"
                type="button"
                disabled={busy}
                onClick={() => void setPurchasable(false)}
              >
                {translate("disablePurchasing")}
              </button>
            )}
            {canEnable && (
              <button
                className="admin-button"
                type="button"
                disabled={busy}
                onClick={() => void setPurchasable(true)}
              >
                {translate("enablePurchasing")}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="admin-form-hint">{translate("ownerComplianceOnly")}</p>
      )}
      {message && (
        <p className="admin-form-message" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </section>
  );
}
