"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import {
  trackOrder,
  type TrackingState,
} from "@/modules/orders/tracking-action";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

const initialState: TrackingState = { status: "idle" };

const orderStatusKey = {
  pending_confirmation: "orderStatusPendingConfirmation",
  confirmed: "orderStatusConfirmed",
  processing: "orderStatusProcessing",
  shipped: "orderStatusShipped",
  delivered: "orderStatusDelivered",
  cancelled: "orderStatusCancelled",
  returned: "orderStatusReturned",
} as const;

const paymentStatusKey = {
  pending: "paymentStatusPending",
  authorized: "paymentStatusAuthorized",
  paid: "paymentStatusPaid",
  failed: "paymentStatusFailed",
  partially_refunded: "paymentStatusPartiallyRefunded",
  refunded: "paymentStatusRefunded",
} as const;

const shipmentStatusKey = {
  not_fulfilled: "shipmentStatusNotFulfilled",
  ready: "shipmentStatusReady",
  shipped: "shipmentStatusShipped",
  delivered: "shipmentStatusDelivered",
  exception: "shipmentStatusException",
  returned: "shipmentStatusReturned",
  cancelled: "shipmentStatusCancelled",
} as const;

export function OrderTrackingForm({
  locale,
}: Readonly<{ locale: StorefrontLocale }>) {
  const translate = useTranslations("Storefront");
  const [state, formAction, pending] = useActionState(trackOrder, initialState);
  const error =
    state.status === "invalid"
      ? translate("trackingInvalid")
      : state.status === "not_found"
        ? translate("trackingNotFound")
        : state.status === "unavailable"
          ? translate("trackingUnavailable")
          : null;

  return (
    <div className="tracking-page__content">
      <form action={formAction} className="tracking-form">
        <div className="text-field">
          <label className="text-field__label" htmlFor="tracking-order-number">
            {translate("trackingOrderNumber")}
          </label>
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className="text-field__control"
            id="tracking-order-number"
            maxLength={16}
            name="order_number"
            required
          />
        </div>
        <div className="text-field">
          <label className="text-field__label" htmlFor="tracking-phone">
            {translate("trackingPhone")}
          </label>
          <input
            autoComplete="tel"
            className="text-field__control"
            id="tracking-phone"
            maxLength={40}
            name="customer_phone"
            required
            type="tel"
          />
        </div>
        <button
          className="ui-button ui-button--primary"
          disabled={pending}
          type="submit"
        >
          {pending
            ? translate("trackingSearching")
            : translate("trackingSubmit")}
        </button>
      </form>

      {error && (
        <p aria-live="polite" className="tracking-message" role="status">
          {error}
        </p>
      )}

      {state.status === "found" && (
        <section
          aria-labelledby="tracking-result-title"
          className="tracking-result"
          aria-live="polite"
        >
          <h2 id="tracking-result-title">{translate("trackingResultTitle")}</h2>
          <dl className="tracking-result__details">
            <div>
              <dt>{translate("orderNumberLabel")}</dt>
              <dd>{state.order_number}</dd>
            </div>
            <div>
              <dt>{translate("orderStatusLabel")}</dt>
              <dd>{translate(orderStatusKey[state.order_status])}</dd>
            </div>
            <div>
              <dt>{translate("trackingPaymentStatus")}</dt>
              <dd>{translate(paymentStatusKey[state.payment_status])}</dd>
            </div>
            <div>
              <dt>{translate("trackingShipmentStatus")}</dt>
              <dd>{translate(shipmentStatusKey[state.shipment_status])}</dd>
            </div>
            <div>
              <dt>{translate("trackingLastUpdated")}</dt>
              <dd>
                {new Intl.DateTimeFormat(
                  locale === "ar" ? "ar-EG" : "en-EG",
                  { dateStyle: "medium", timeStyle: "short" },
                ).format(new Date(state.last_updated_at))}
              </dd>
            </div>
            {state.carrier_code && (
              <div>
                <dt>{translate("trackingCarrier")}</dt>
                <dd>{state.carrier_code}</dd>
              </div>
            )}
            {state.tracking_number && (
              <div>
                <dt>{translate("trackingReference")}</dt>
                <dd>{state.tracking_number}</dd>
              </div>
            )}
            {state.shipped_at && (
              <div>
                <dt>{translate("trackingShippedAt")}</dt>
                <dd>
                  {new Intl.DateTimeFormat(
                    locale === "ar" ? "ar-EG" : "en-EG",
                    { dateStyle: "medium", timeStyle: "short" },
                  ).format(new Date(state.shipped_at))}
                </dd>
              </div>
            )}
            {state.delivered_at && (
              <div>
                <dt>{translate("trackingDeliveredAt")}</dt>
                <dd>
                  {new Intl.DateTimeFormat(
                    locale === "ar" ? "ar-EG" : "en-EG",
                    { dateStyle: "medium", timeStyle: "short" },
                  ).format(new Date(state.delivered_at))}
                </dd>
              </div>
            )}
          </dl>
          {state.status_timeline.length > 0 && (
            <section aria-labelledby="tracking-timeline-title">
              <h3 id="tracking-timeline-title">
                {translate("trackingTimeline")}
              </h3>
              <ol className="tracking-result__timeline">
                {state.status_timeline.map((item, index) => (
                  <li key={`${item.created_at}:${index}`}>
                    <span>{translate(orderStatusKey[item.to_status])}</span>
                    <time dateTime={item.created_at}>
                      {new Intl.DateTimeFormat(
                        locale === "ar" ? "ar-EG" : "en-EG",
                        { dateStyle: "medium", timeStyle: "short" },
                      ).format(new Date(item.created_at))}
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </section>
      )}
    </div>
  );
}
