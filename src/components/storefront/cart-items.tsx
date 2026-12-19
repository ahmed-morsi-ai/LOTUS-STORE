"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatPiasters } from "@/modules/cart/formatting";
import { useCart } from "@/components/storefront/cart-provider";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

export function CartItems({
  locale,
}: Readonly<{ locale: StorefrontLocale }>) {
  const translate = useTranslations("Storefront");
  const cart = useCart();
  const quote = cart.quote;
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
  const items = quoteMatchesCart ? quote.items : [];

  if (cart.lines.length === 0) {
    return (
      <p className="cart-empty" role="status">
        {translate("cartEmpty")}
      </p>
    );
  }

  if (!quoteMatchesCart) {
    return (
      <>
        <p aria-live="polite" className="cart-empty" role="status">
          {cart.quoting
            ? translate("cartRefreshing")
            : cart.quote && !cart.quote.ok
              ? cart.quote.reason === "configuration"
                ? translate("checkoutConfigurationError")
                : translate("cartQuoteError")
              : translate("cartRefreshing")}
        </p>
        <ul className="cart-items">
          {cart.lines.map((line) => (
            <li className="cart-item" key={line.variant_id}>
              <button
                className="cart-item__remove"
                onClick={() => cart.removeLine(line.variant_id)}
                type="button"
              >
                {translate("cartRemove")}
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <ul className="cart-items">
      {items.map((item) => {
        const variantLabel = [
          item.size_label
            ? `${translate("sizeLabel")}: ${item.size_label}`
            : null,
          item.volume_ml !== null
            ? `${translate("volumeLabel")}: ${item.volume_ml} ml`
            : null,
          item.color
            ? `${translate("colorLabel")}: ${item.color}`
            : null,
        ].filter((value): value is string => value !== null);
        const statusMessage =
          item.status === "removed"
            ? translate("cartItemRemoved")
            : item.status === "out_of_stock"
              ? translate("cartItemOutOfStock")
              : item.status === "fragrance_locked"
                ? translate("cartItemFragranceLocked")
                : null;

        return (
          <li className="cart-item" key={item.variant_id}>
            <div className="cart-item__info">
              {item.product_slug ? (
                <Link
                  className="cart-item__name"
                  href={`/products/${item.product_slug}`}
                  locale={locale}
                >
                  {item.product_name}
                </Link>
              ) : (
                <p className="cart-item__name">
                  {translate("cartUnresolvedItem")}
                </p>
              )}
              {variantLabel.length > 0 && (
                <p className="cart-item__variant">
                  {variantLabel.join(" · ")}
                </p>
              )}
              {item.price_piasters !== null && (
                <p className="cart-item__price">
                  {formatPiasters(item.price_piasters, locale)}
                </p>
              )}
              {item.price_changed && (
                <p className="cart-item__warning" role="status">
                  {translate("cartPriceChanged")}
                </p>
              )}
              {statusMessage && (
                <p className="cart-item__warning" role="status">
                  {statusMessage}
                </p>
              )}
            </div>

            <div className="cart-item__actions">
              <label className="cart-item__quantity-label">
                <span>{translate("cartQuantity")}</span>
                <input
                  aria-label={translate("cartQuantityFor", {
                    product: item.product_name ?? translate("cartUnresolvedItem"),
                  })}
                  max={99}
                  min={1}
                  onChange={(event) =>
                    cart.setQuantity(
                      item.variant_id,
                      Number(event.currentTarget.value),
                    )
                  }
                  type="number"
                  value={item.quantity}
                />
              </label>
              <button
                className="cart-item__remove"
                onClick={() => cart.removeLine(item.variant_id)}
                type="button"
              >
                {translate("cartRemove")}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
