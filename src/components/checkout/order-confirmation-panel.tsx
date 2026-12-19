"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCart } from "@/components/storefront/cart-provider";
import { formatPiasters } from "@/modules/cart/formatting";
import { clearCheckoutAttemptKey } from "@/modules/checkout/idempotency";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

type OrderStatus =
  | "pending_confirmation"
  | "confirmed"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "returned";

export type OrderConfirmationData = Readonly<{
  order_number: string;
  order_status: OrderStatus;
  total_piasters: string;
}>;

const orderStatusKey: Record<OrderStatus, string> = {
  pending_confirmation: "orderStatusPendingConfirmation",
  confirmed: "orderStatusConfirmed",
  processing: "orderStatusProcessing",
  shipped: "orderStatusShipped",
  delivered: "orderStatusDelivered",
  cancelled: "orderStatusCancelled",
  returned: "orderStatusReturned",
};

export function OrderConfirmationPanel({
  locale,
  order,
}: Readonly<{
  locale: StorefrontLocale;
  order: OrderConfirmationData | null;
}>) {
  const translate = useTranslations("Storefront");
  const { clearCart } = useCart();

  useEffect(() => {
    clearCart();
    clearCheckoutAttemptKey();
  }, [clearCart]);

  if (!order) {
    return (
      <div className="order-confirmation">
        <p role="status">{translate("orderConfirmationUnavailable")}</p>
        <Link className="ui-button ui-button--primary" href="/" locale={locale}>
          {translate("shopTitle")}
        </Link>
      </div>
    );
  }

  return (
    <section className="order-confirmation" aria-labelledby="order-confirmation-title">
      <h2 id="order-confirmation-title">
        {translate("orderConfirmationTitle")}
      </h2>
      <dl className="order-confirmation__summary">
        <div>
          <dt>{translate("orderNumberLabel")}</dt>
          <dd>{order.order_number}</dd>
        </div>
        <div>
          <dt>{translate("orderStatusLabel")}</dt>
          <dd>{translate(orderStatusKey[order.order_status])}</dd>
        </div>
        <div>
          <dt>{translate("checkoutTotal")}</dt>
          <dd>{formatPiasters(order.total_piasters, locale)}</dd>
        </div>
      </dl>
      <Link className="ui-button ui-button--primary" href="/" locale={locale}>
        {translate("shopTitle")}
      </Link>
    </section>
  );
}
