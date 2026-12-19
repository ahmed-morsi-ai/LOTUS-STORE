"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { CartDrawer } from "@/components/storefront/cart-drawer";
import { quoteCart, type CartQuoteResult } from "@/modules/cart/actions";
import {
  getCartSnapshot,
  getServerCartSnapshot,
  subscribeToCart,
  updateCartLines,
  type CartLine,
} from "@/modules/cart/cart-state";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

type AddLineResult =
  | { ok: true }
  | {
      ok: false;
      reason: "not_available" | "configuration" | "unavailable";
    };

type CartContextValue = Readonly<{
  lines: CartLine[];
  quote: CartQuoteResult | null;
  hydrated: boolean;
  quoting: boolean;
  drawerOpen: boolean;
  count: number;
  addLine: (variantId: string) => Promise<AddLineResult>;
  setQuantity: (variantId: string, quantity: number) => void;
  removeLine: (variantId: string) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  refreshQuote: () => Promise<CartQuoteResult>;
  clearCart: () => void;
}>;

const CartContext = createContext<CartContextValue | null>(null);

function observedPrices(quote: CartQuoteResult | null) {
  if (!quote?.ok) {
    return [];
  }

  return quote.items.flatMap((item) =>
    item.price_piasters === null
      ? []
      : [
          {
            variant_id: item.variant_id,
            price_piasters: item.price_piasters,
          },
        ],
  );
}

export function CartProvider({
  children,
  locale,
}: Readonly<{ children: ReactNode; locale: StorefrontLocale }>) {
  const snapshot = useSyncExternalStore(
    subscribeToCart,
    getCartSnapshot,
    getServerCartSnapshot,
  );
  const { lines, hydrated } = snapshot;
  const [quote, setQuote] = useState<CartQuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const quoteSequence = useRef(0);
  const linesRef = useRef(lines);
  const quoteRef = useRef(quote);

  useEffect(() => {
    linesRef.current = lines;
    quoteRef.current = quote;
  }, [lines, quote]);

  const refreshQuote = useCallback(async () => {
    if (!hydrated) {
      return { ok: false, reason: "unavailable" } as const;
    }

    const sequence = ++quoteSequence.current;
    setQuoting(true);
    const result = await quoteCart({
      locale,
      lines: linesRef.current,
      observedPrices: observedPrices(quoteRef.current),
    });
    if (sequence === quoteSequence.current) {
      setQuote(result);
      setQuoting(false);
    }
    return result;
  }, [hydrated, locale]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        return refreshQuote();
      }
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [hydrated, lines, refreshQuote]);

  const addLine = useCallback(
    async (variantId: string): Promise<AddLineResult> => {
      const current = lines.find((line) => line.variant_id === variantId);
      const nextQuantity = (current?.quantity ?? 0) + 1;
      if (nextQuantity > 99) {
        return { ok: false, reason: "not_available" };
      }

      const nextLines = current
        ? lines.map((line) =>
            line.variant_id === variantId
              ? { ...line, quantity: nextQuantity }
              : line,
          )
        : [...lines, { variant_id: variantId, quantity: 1 }];
      if (nextLines.length > 50) {
        return { ok: false, reason: "not_available" };
      }

      const result = await quoteCart({
        locale,
        lines: nextLines,
        observedPrices: observedPrices(quote),
      });
      if (!result.ok) {
        setQuote(result);
        return {
          ok: false,
          reason:
            result.reason === "configuration"
              ? "configuration"
              : "unavailable",
        };
      }

      setQuote(result);
      if (result.items.some((item) => item.status !== "available")) {
        return { ok: false, reason: "not_available" };
      }

      updateCartLines(nextLines);
      setDrawerOpen(true);
      return { ok: true };
    },
    [lines, locale, quote],
  );

  const setQuantity = useCallback((variantId: string, quantity: number) => {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return;
    }
    updateCartLines(
      lines.map((line) =>
        line.variant_id === variantId ? { ...line, quantity } : line,
      ),
    );
  }, [lines]);

  const removeLine = useCallback(
    (variantId: string) => {
      updateCartLines(lines.filter((line) => line.variant_id !== variantId));
    },
    [lines],
  );

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const clearCart = useCallback(() => {
    updateCartLines([]);
    setQuote(null);
    setDrawerOpen(false);
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      quote,
      hydrated,
      quoting,
      drawerOpen,
      count: lines.reduce((total, line) => total + line.quantity, 0),
      addLine,
      setQuantity,
      removeLine,
      openDrawer,
      closeDrawer,
      refreshQuote,
      clearCart,
    }),
    [
      addLine,
      clearCart,
      closeDrawer,
      drawerOpen,
      hydrated,
      lines,
      openDrawer,
      quote,
      quoting,
      refreshQuote,
      removeLine,
      setQuantity,
    ],
  );

  return (
    <CartContext.Provider value={value}>
      {children}
      <CartDrawer locale={locale} />
    </CartContext.Provider>
  );
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return value;
}
