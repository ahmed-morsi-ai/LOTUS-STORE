import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AccountPageShell } from "@/components/account/account-page-shell";
import { routing } from "@/i18n/routing";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { formatPiasters } from "@/modules/cart/formatting";
import {
  loadAccountOrder,
  requireAccountClient,
} from "@/modules/account/server";

type AccountOrderPageProps = Readonly<{
  params: Promise<{ locale: string; orderNumber: string }>;
}>;

const orderNumberSchema = /^[A-Z0-9-]{1,32}$/;

const orderStatusKey = {
  pending_confirmation: "orderStatusPendingConfirmation",
  confirmed: "orderStatusConfirmed",
  processing: "orderStatusProcessing",
  shipped: "orderStatusShipped",
  delivered: "orderStatusDelivered",
  cancelled: "orderStatusCancelled",
  returned: "orderStatusReturned",
} as const;

const bostaStateKey = {
  "10": "trackingState10",
  "11": "trackingState11",
  "20": "trackingState20",
  "21": "trackingState21",
  "22": "trackingState22",
  "23": "trackingState23",
  "24": "trackingState24",
  "25": "trackingState25",
  "30": "trackingState30",
  "40": "trackingState40",
  "41": "trackingState41Delivery",
  "45": "trackingState45",
  "46": "trackingState46",
  "47": "trackingState47",
  "48": "trackingState48",
  "49": "trackingState49",
  "60": "trackingState60",
  "100": "trackingState100",
  "101": "trackingState101",
  "102": "trackingState102",
  "103": "trackingState103",
  "104": "trackingState104",
  "105": "trackingState105",
} as const;

function isBostaStateCode(code: string): code is keyof typeof bostaStateKey {
  return Object.hasOwn(bostaStateKey, code);
}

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

export async function generateMetadata({
  params,
}: AccountOrderPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({ locale, namespace: "Account" });
  return { title: translate("ordersTitle") };
}

export default async function AccountOrderPage({
  params,
}: AccountOrderPageProps) {
  const { locale, orderNumber } = await params;
  if (
    !hasLocale(routing.locales, locale) ||
    !orderNumberSchema.test(orderNumber)
  ) {
    notFound();
  }
  const [accountTranslate, storefrontTranslate] = await Promise.all([
    getTranslations({ locale, namespace: "Account" }),
    getTranslations({ locale, namespace: "Storefront" }),
  ]);
  const title = accountTranslate("ordersTitle");

  if (!isPublicSupabaseConfigured()) {
    const authTranslate = await getTranslations({
      locale,
      namespace: "Auth",
    });
    return (
      <AccountPageShell locale={locale} title={title}>
        <p aria-live="polite" className="account-page__message" role="status">
          {authTranslate("authenticationNotConfigured")}
        </p>
      </AccountPageShell>
    );
  }

  const account = await requireAccountClient(
    locale,
    `/${locale}/account/orders/${orderNumber}`,
  );
  if (account.status !== "ready") {
    return (
      <AccountPageShell locale={locale} title={title}>
        <p aria-live="polite" className="account-page__message" role="status">
          {accountTranslate("ordersUnavailable")}
        </p>
      </AccountPageShell>
    );
  }

  const result = await loadAccountOrder(
    account.supabase,
    account.user.id,
    orderNumber,
  );
  if (result.status === "not_found") {
    notFound();
  }
  if (result.status !== "ready") {
    return (
      <AccountPageShell locale={locale} title={title}>
        <p aria-live="polite" className="account-page__message" role="status">
          {accountTranslate("ordersUnavailable")}
        </p>
      </AccountPageShell>
    );
  }

  const order = result.order;
  const timeline = result.timeline;
  const formatTimestamp = (value: string) =>
    new Intl.DateTimeFormat(
      locale === "ar" ? "ar-EG" : "en-EG",
      { dateStyle: "medium", timeStyle: "short" },
    ).format(new Date(value));
  return (
    <AccountPageShell locale={locale} title={title}>
      <section
        aria-labelledby="account-order-number"
        className="account-order-detail"
      >
        <h2 id="account-order-number">{order.order_number}</h2>
        <dl className="account-order-detail__summary">
          <div>
            <dt>{storefrontTranslate("orderStatusLabel")}</dt>
            <dd>{storefrontTranslate(orderStatusKey[order.status])}</dd>
          </div>
          <div>
            <dt>{accountTranslate("paymentStatus")}</dt>
            <dd>{storefrontTranslate(paymentStatusKey[order.payment_status])}</dd>
          </div>
          <div>
            <dt>{accountTranslate("deliveryStatus")}</dt>
            <dd>
              {storefrontTranslate(shipmentStatusKey[order.shipment_status])}
            </dd>
          </div>
          <div>
            <dt>{accountTranslate("placedAt")}</dt>
            <dd>
              {new Intl.DateTimeFormat(
                locale === "ar" ? "ar-EG" : "en-EG",
                { dateStyle: "medium", timeStyle: "short" },
              ).format(new Date(order.created_at))}
            </dd>
          </div>
          <div>
            <dt>{accountTranslate("total")}</dt>
            <dd>{formatPiasters(order.total_piasters, locale)}</dd>
          </div>
          {timeline.carrier_code && (
            <div>
              <dt>{storefrontTranslate("trackingCarrier")}</dt>
              <dd>{timeline.carrier_code}</dd>
            </div>
          )}
          {timeline.tracking_number && (
            <div>
              <dt>{storefrontTranslate("trackingReference")}</dt>
              <dd>{timeline.tracking_number}</dd>
            </div>
          )}
          {timeline.shipped_at && (
            <div>
              <dt>{storefrontTranslate("trackingShippedAt")}</dt>
              <dd>{formatTimestamp(timeline.shipped_at)}</dd>
            </div>
          )}
          {timeline.delivered_at && (
            <div>
              <dt>{storefrontTranslate("trackingDeliveredAt")}</dt>
              <dd>{formatTimestamp(timeline.delivered_at)}</dd>
            </div>
          )}
        </dl>
        {timeline.status_timeline.length > 0 && (
          <>
            <h3>{storefrontTranslate("orderHistoryTimeline")}</h3>
            <ol className="account-order-detail__timeline">
              {timeline.status_timeline.map((item, index) => (
                <li key={`${item.created_at}:${index}`}>
                  <span>
                    {storefrontTranslate(orderStatusKey[item.to_status])}
                  </span>
                  <time dateTime={item.created_at}>
                    {formatTimestamp(item.created_at)}
                  </time>
                </li>
              ))}
            </ol>
          </>
        )}
        {timeline.events.length > 0 && (
          <>
            <h3>{storefrontTranslate("trackingTimeline")}</h3>
            <ol className="account-order-detail__timeline">
              {timeline.events.map((item, index) => {
                const isReturn = ["CRP", "RTO", "EXCHANGE"].includes(
                  item.event_type?.toUpperCase() ?? "",
                );
                const key = item.state_code === "41" && isReturn
                  ? "trackingState41Return"
                  : isBostaStateCode(item.state_code)
                    ? bostaStateKey[item.state_code]
                    : null;
                return (
                  <li key={`${item.created_at}:${index}`}>
                    <span>
                      {key ? storefrontTranslate(key) : `Bosta · ${item.state_code}`}
                    </span>
                    <time dateTime={item.created_at}>
                      {formatTimestamp(item.created_at)}
                    </time>
                  </li>
                );
              })}
            </ol>
          </>
        )}
        <h3>{accountTranslate("items")}</h3>
        <ul className="account-order-detail__items">
          {result.items.map((item, index) => (
            <li
              className="account-order-detail__item"
              key={`${item.sku_snapshot}:${index}`}
            >
              <h4>
                {locale === "ar"
                  ? item.product_name_ar_snapshot
                  : item.product_name_en_snapshot}
              </h4>
              <p>
                {accountTranslate("quantity")}: {item.quantity}
              </p>
              <p>
                {accountTranslate("unitPrice")}:{" "}
                {formatPiasters(item.unit_price_piasters, locale)}
              </p>
              <p>
                {accountTranslate("lineTotal")}:{" "}
                {formatPiasters(item.line_total_piasters, locale)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </AccountPageShell>
  );
}
