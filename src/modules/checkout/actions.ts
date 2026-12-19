"use server";

import {
  buildCheckoutQuote,
  type CheckoutQuoteResult,
} from "@/modules/checkout/quote-server";

export type { CheckoutQuoteResult } from "@/modules/checkout/quote-server";

export async function quoteCheckout(
  input: unknown,
): Promise<CheckoutQuoteResult> {
  return buildCheckoutQuote(input);
}
