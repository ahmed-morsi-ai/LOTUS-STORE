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
