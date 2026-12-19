"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CartItems } from "@/components/storefront/cart-items";
import { CartTotals } from "@/components/storefront/cart-totals";
import { useCart } from "@/components/storefront/cart-provider";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

export function CartDrawer({
  locale,
}: Readonly<{ locale: StorefrontLocale }>) {
  const translate = useTranslations("Storefront");
  const { closeDrawer, drawerOpen } = useCart();
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    const panel = panelRef.current;
    document.body.style.overflow = "hidden";
    panel?.focus();

    function trapFocus(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDrawer();
        return;
      }

      if (event.key !== "Tab" || !panel) {
        return;
      }

      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", trapFocus);
    return () => {
      document.removeEventListener("keydown", trapFocus);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [closeDrawer, drawerOpen]);

  if (!drawerOpen) {
    return null;
  }

  return (
    <div className="cart-drawer">
      <button
        aria-label={translate("cartClose")}
        className="cart-drawer__backdrop"
        onClick={closeDrawer}
        tabIndex={-1}
        type="button"
      />
      <aside
        aria-labelledby="cart-drawer-title"
        aria-modal="true"
        className="cart-drawer__panel"
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className="cart-drawer__header">
          <h2 id="cart-drawer-title">{translate("cartTitle")}</h2>
          <button
            aria-label={translate("cartClose")}
            className="cart-drawer__close"
            onClick={closeDrawer}
            type="button"
          >
            {translate("cartClose")}
          </button>
        </header>
        <div className="cart-drawer__body">
          <CartItems locale={locale} />
        </div>
        <footer className="cart-drawer__footer">
          <CartTotals locale={locale} />
          <Link className="cart-drawer__view-cart" href="/cart" locale={locale}>
            {translate("cartViewFull")}
          </Link>
        </footer>
      </aside>
    </div>
  );
}
