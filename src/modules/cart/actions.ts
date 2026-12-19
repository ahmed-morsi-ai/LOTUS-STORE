"use server";

import {
  buildCartQuote,
  type CartQuoteResult,
} from "@/modules/cart/quote-server";

export type { CartQuoteItem, CartQuoteResult } from "@/modules/cart/quote-server";

export async function quoteCart(input: unknown): Promise<CartQuoteResult> {
  return buildCartQuote(input);
}
