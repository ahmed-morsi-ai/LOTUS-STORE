"use client";

import { useTranslations } from "next-intl";
import { useCart } from "@/components/storefront/cart-provider";

export function CartControl() {
  const translate = useTranslations("Storefront");
  const cart = useCart();

  return (
    <button
      aria-label={
        cart.hydrated
          ? translate("cartOpenWithCount", { count: cart.count })
          : translate("cartOpen")
      }
      className="store-cart-control"
      onClick={cart.openDrawer}
      type="button"
    >
      <span>{translate("cartLabel")}</span>
      {cart.hydrated && (
        <span aria-hidden="true" className="store-cart-control__count">
          {cart.count}
        </span>
      )}
    </button>
  );
}
