"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatPiasters } from "@/modules/cart/formatting";
import { useCart } from "@/components/storefront/cart-provider";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

export function CartTotals({
  locale,
  showCheckoutLink = true,
}: Readonly<{
  locale: StorefrontLocale;
  showCheckoutLink?: boolean;
}>) {
  const translate = useTranslations("Storefront");
  const cart = useCart();
  const quote = cart.quote;
  const shippingThreshold =
    quote?.ok && quote.free_shipping_threshold_piasters !== null
      ? BigInt(quote.free_shipping_threshold_piasters)
      : null;
  const subtotal =
    quote?.ok && quote.subtotal_piasters !== null
      ? BigInt(quote.subtotal_piasters)
      : null;
  const zero = BigInt(0);
  const hundred = BigInt(100);
  const shippingProgress =
    shippingThreshold !== null && subtotal !== null
      ? shippingThreshold === zero
        ? 100
        : Number(
            ((subtotal * hundred) / shippingThreshold) > hundred
              ? hundred
              : (subtotal * hundred) / shippingThreshold,
          )
      : null;
  const remainingForFreeShipping =
    shippingThreshold !== null && subtotal !== null
      ? (shippingThreshold > subtotal
          ? shippingThreshold - subtotal
            : zero
        ).toString()
      : null;
  const validItems =
    quote?.ok &&
    quote.items.length > 0 &&
    quote.items.every((item) => item.status === "available");
  const quoteMatchesCart =
    quote?.ok &&
    quote.items.length === cart.lines.length &&
    cart.lines.every((line) =>
      quote.items.some(
        (item) =>
          item.variant_id === line.variant_id &&
          item.quantity === line.quantity,
      ),
    );
  const checkoutEnabled = Boolean(
    validItems &&
      quoteMatchesCart &&
      !cart.quoting &&
      quote?.ok &&
    !quote.items.some((item) => item.price_changed) &&
      quote.subtotal_piasters !== null &&
      quote.cod_enabled &&
      !quote.maintenance_mode,
  );
  let message: string | null = null;

  if (
    cart.quoting ||
    (cart.lines.length > 0 && !quoteMatchesCart && quote?.ok)
  ) {
    message = translate("cartRefreshing");
  } else if (quote && !quote.ok) {
    message =
      quote.reason === "configuration"
        ? translate("checkoutConfigurationError")
        : translate("cartQuoteError");
  } else if (quote?.ok && quote.maintenance_mode) {
    message = translate("checkoutUnavailable");
  } else if (quote?.ok && !quote.cod_enabled) {
    message = translate("checkoutPaymentUnavailable");
  } else if (quote?.ok && quote.items.some((item) => item.status !== "available")) {
    message = translate("cartResolveIssues");
  } else if (quote?.ok && quote.items.some((item) => item.price_changed)) {
    message = translate("cartPriceChanged");
  }

  return (
    <div className="cart-totals">
      {quote?.ok && quote.subtotal_piasters !== null && (
        <p className="cart-totals__subtotal">
          <span>{translate("cartSubtotal")}</span>
          <strong>{formatPiasters(quote.subtotal_piasters, locale)}</strong>
        </p>
      )}
      {quote?.ok &&
        quote.subtotal_piasters !== null &&
        quote.cod_fee_piasters !== "0" && (
        <p className="cart-totals__cod-fee">
          <span>{translate("checkoutCodFeeLabel")}</span>
          <strong>{formatPiasters(quote.cod_fee_piasters, locale)}</strong>
        </p>
      )}
      {shippingProgress !== null && remainingForFreeShipping !== null && (
        <div className="cart-totals__shipping-progress">
          <p>
            {remainingForFreeShipping === "0"
              ? translate("freeShippingThresholdReached")
              : translate("freeShippingThresholdRemaining", {
                  amount: formatPiasters(remainingForFreeShipping, locale),
                })}
          </p>
          <progress
            aria-label={translate("freeShippingProgress")}
            max={100}
            value={shippingProgress}
          />
        </div>
      )}
      {message && (
        <p aria-live="polite" className="cart-totals__message" role="status">
          {message}
        </p>
      )}
      {showCheckoutLink && (
        <Link
          aria-disabled={!checkoutEnabled}
          className={`ui-button ui-button--primary${checkoutEnabled ? "" : " is-disabled"}`}
          href="/checkout"
          locale={locale}
          onClick={(event) => {
            if (!checkoutEnabled) {
              event.preventDefault();
            }
          }}
        >
          {translate("checkoutContinue")}
        </Link>
      )}
    </div>
  );
}
