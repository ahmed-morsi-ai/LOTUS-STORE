"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import type { AdminLocale } from "@/lib/auth/admin";
import {
  sendOrderToBostaAction,
  syncOrderBostaAction,
  terminateOrderShipmentAction,
  transitionOrderAction,
} from "@/modules/admin/operations-actions";

type Props = Readonly<{
  locale: AdminLocale;
  orderId: string;
  deliveryId: string | null;
  trackingNumber: string | null;
}>;

export function OrderShipmentControls({ locale, orderId, deliveryId, trackingNumber }: Props) {
  const t = useTranslations("Admin.Operations");
  const [message, setMessage] = useState("");

  function showResult(result: { ok: boolean; code?: string; demo?: boolean; termination?: string }) {
    setMessage(result.ok
      ? t(result.termination === "failed" || result.termination === "lookup_failed"
        ? "terminationFailedAfterSave"
        : result.demo || result.termination === "demo" ? "demoNoWrite" : "saved")
      : t(`error_${result.code ?? "unavailable"}`));
  }

  async function transition(formData: FormData) {
    showResult(await transitionOrderAction(formData));
  }
  async function send(formData: FormData) {
    showResult(await sendOrderToBostaAction(formData));
  }
  async function sync(formData: FormData) {
    showResult(await syncOrderBostaAction(formData));
  }
  async function terminate(formData: FormData) {
    showResult(await terminateOrderShipmentAction(formData));
  }
  function confirmTransition(event: FormEvent<HTMLFormElement>) {
    const formData = new FormData(event.currentTarget);
    const status = formData.get("status");
    if ((status === "cancelled" || status === "returned") && !window.confirm(t("confirmOrderChange"))) {
      event.preventDefault();
    }
  }
  function confirmTermination(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(t("confirmTerminateShipment"))) event.preventDefault();
  }

  return (
    <article className="admin-form-card">
      <h2>{t("shipmentControls")}</h2>
      {message && <p className="admin-form-message" role="status" aria-live="polite">{message}</p>}
      <form action={transition} onSubmit={confirmTransition}>
        <input type="hidden" name="locale" value={locale}/>
        <input type="hidden" name="order_id" value={orderId}/>
        <label>{t("orderStatus")}<select name="status"><option value="confirmed">{t("orderConfirmed")}</option><option value="processing">{t("orderProcessing")}</option><option value="shipped">{t("orderShipped")}</option><option value="delivered">{t("orderDelivered")}</option><option value="cancelled">{t("orderCancelled")}</option><option value="returned">{t("orderReturned")}</option></select></label>
        <label>{t("reason")}<input name="reason" maxLength={500}/></label>
        <button className="admin-button" type="submit">{t("applyTransition")}</button>
      </form>
      {!deliveryId && (
        <form action={send}>
          <input type="hidden" name="locale" value={locale}/>
          <input type="hidden" name="order_id" value={orderId}/>
          <label>{t("packageType")}<select name="package_type" defaultValue="SMALL"><option value="SMALL">{t("packageSmall")}</option><option value="MEDIUM">{t("packageMedium")}</option><option value="LARGE">{t("packageLarge")}</option><option value="Light Bulky">{t("packageLightBulky")}</option><option value="Heavy Bulky">{t("packageHeavyBulky")}</option></select></label>
          <label className="admin-checkbox"><input type="checkbox" name="allow_to_open_package" value="true"/>{t("allowToOpenPackage")}</label>
          <label>{t("deliveryImages")}<textarea name="delivery_images" dir="ltr" spellCheck={false} placeholder={t("deliveryImagesPlaceholder")}/></label>
          <button className="admin-button" type="submit">{t("sendToBosta")}</button>
        </form>
      )}
      {deliveryId && (
        <div className="admin-inline-actions">
          <a className="admin-button" href={`/api/admin/bosta/awb/${encodeURIComponent(deliveryId)}`}>{t("downloadAwb")}</a>
          {trackingNumber && <a className="admin-button" href={`/api/admin/bosta/mass-awb?trackingNumbers=${encodeURIComponent(trackingNumber)}`}>{t("downloadMassAwb")}</a>}
          <form action={sync}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="order_id" value={orderId}/><button className="admin-button" type="submit">{t("syncTracking")}</button></form>
          <form action={terminate} onSubmit={confirmTermination}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="order_id" value={orderId}/><button className="admin-button admin-button--danger" type="submit">{t("terminateShipment")}</button></form>
        </div>
      )}
      {trackingNumber && <p>{t("trackingReference")}: <span dir="ltr">{trackingNumber}</span></p>}
    </article>
  );
}
