import "server-only";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { buildCartQuote } from "@/modules/cart/quote-server";
import { cartLinesSchema } from "@/modules/cart/cart-state";

const checkoutQuoteInputSchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    lines: cartLinesSchema,
    observedPrices: z
      .array(
        z.object({
          variant_id: z.string().uuid(),
          price_piasters: z.number().int().safe().nonnegative(),
        }),
      )
      .max(50),
    governorate_code: z.string().trim().min(1).max(80),
    discount_code: z.string().trim().max(64).nullable(),
  })
  .strict();

const integerPiastersSchema = z
  .union([
    z.number().int().safe().nonnegative(),
    z.string().regex(/^\d+$/),
  ])
  .transform((value) => BigInt(value));

const shippingZoneSchema = z.object({
  governorate_code: z.string().min(1).max(80),
  fee_piasters: integerPiastersSchema,
  name_ar: z.string().min(1),
  name_en: z.string().min(1),
});

const discountSchema = z.object({
  code: z.string().regex(/^[A-Z0-9_-]{2,64}$/),
  discount_type: z.enum(["fixed_piasters", "percentage_basis_points"]),
  value: integerPiastersSchema,
  max_discount_piasters: integerPiastersSchema.nullable(),
  minimum_subtotal_piasters: integerPiastersSchema,
  usage_limit: integerPiastersSchema.nullable(),
  usage_count: integerPiastersSchema,
  starts_at: z.string().datetime({ offset: true }).nullable(),
  ends_at: z.string().datetime({ offset: true }).nullable(),
  is_active: z.boolean(),
});

export type CheckoutQuoteResult =
  | Readonly<{
      ok: true;
      subtotal_piasters: string;
      discount_piasters: string;
      shipping_piasters: string;
      cod_fee_piasters: string;
      total_piasters: string;
      discount_code: string | null;
      shipping_name: string;
    }>
  | Readonly<{
      ok: false;
      reason:
        | "invalid"
        | "configuration"
        | "unavailable"
        | "items_unavailable"
        | "price_changed"
        | "prices_hidden"
        | "payment_disabled"
        | "checkout_maintenance"
        | "invalid_shipping"
        | "invalid_discount";
    }>;

export async function buildCheckoutQuote(
  input: unknown,
): Promise<CheckoutQuoteResult> {
  const parsed = checkoutQuoteInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "invalid" };
  }

  const cartQuote = await buildCartQuote({
    locale: parsed.data.locale,
    lines: parsed.data.lines,
    observedPrices: parsed.data.observedPrices,
  });
  if (!cartQuote.ok) {
    return {
      ok: false,
      reason:
        cartQuote.reason === "configuration"
          ? "configuration"
          : cartQuote.reason === "invalid"
            ? "invalid"
            : "unavailable",
    };
  }
  if (cartQuote.items.some((item) => item.status !== "available")) {
    return { ok: false, reason: "items_unavailable" };
  }
  if (cartQuote.items.some((item) => item.price_changed)) {
    return { ok: false, reason: "price_changed" };
  }
  if (cartQuote.subtotal_piasters === null) {
    return { ok: false, reason: "prices_hidden" };
  }
  if (cartQuote.maintenance_mode) {
    return { ok: false, reason: "checkout_maintenance" };
  }
  if (!cartQuote.cod_enabled) {
    return { ok: false, reason: "payment_disabled" };
  }

  const service = getServiceRoleClient();
  if (!service.configured || !isPublicSupabaseConfigured()) {
    return { ok: false, reason: "configuration" };
  }

  const supabase = await createClient();
  const governorateCode = parsed.data.governorate_code.toLowerCase();
  const [zoneResult, discountResult] = await Promise.all([
    supabase
      .from("shipping_zones")
      .select("governorate_code, fee_piasters, name_ar, name_en")
      .eq("governorate_code", governorateCode)
      .eq("is_active", true)
      .maybeSingle(),
    parsed.data.discount_code
      ? service.client
          .from("discount_codes")
          .select(
            "code, discount_type, value, max_discount_piasters, minimum_subtotal_piasters, usage_limit, usage_count, starts_at, ends_at, is_active",
          )
          .eq("code", parsed.data.discount_code.toUpperCase())
          .maybeSingle()
      : Promise.resolve(null),
  ]);

  if (zoneResult.error || discountResult?.error) {
    console.error("Unable to load checkout quote rules", {
      shipping: zoneResult.error,
      discount: discountResult?.error,
    });
    return { ok: false, reason: "unavailable" };
  }

  const zone = shippingZoneSchema.safeParse(zoneResult.data);
  if (!zone.success) {
    if (zoneResult.data) {
      console.error("Invalid shipping zone response", zone.error);
    }
    return { ok: false, reason: "invalid_shipping" };
  }

  const subtotal = BigInt(cartQuote.subtotal_piasters);
  let discountAmount = BigInt(0);
  let appliedCode: string | null = null;
  if (discountResult) {
    const discount = discountSchema.safeParse(discountResult.data);
    if (!discount.success || !discountResult.data) {
      return { ok: false, reason: "invalid_discount" };
    }

    const now = Date.now();
    const startsAt = discount.data.starts_at
      ? Date.parse(discount.data.starts_at)
      : null;
    const endsAt = discount.data.ends_at
      ? Date.parse(discount.data.ends_at)
      : null;
    const invalid =
      !discount.data.is_active ||
      (startsAt !== null && startsAt > now) ||
      (endsAt !== null && endsAt <= now) ||
      (discount.data.usage_limit !== null &&
        discount.data.usage_count >= discount.data.usage_limit) ||
      subtotal < discount.data.minimum_subtotal_piasters;

    if (invalid) {
      return { ok: false, reason: "invalid_discount" };
    }

    discountAmount =
      discount.data.discount_type === "fixed_piasters"
        ? subtotal < discount.data.value
          ? subtotal
          : discount.data.value
        : (subtotal / BigInt(10000)) * discount.data.value +
          ((subtotal % BigInt(10000)) * discount.data.value) / BigInt(10000);
    if (
      discount.data.max_discount_piasters !== null &&
      discountAmount > discount.data.max_discount_piasters
    ) {
      discountAmount = discount.data.max_discount_piasters;
    }
    appliedCode = discount.data.code;
  }

  const threshold =
    cartQuote.free_shipping_threshold_piasters === null
      ? null
      : BigInt(cartQuote.free_shipping_threshold_piasters);
  const shipping =
    threshold !== null && subtotal >= threshold
      ? BigInt(0)
      : zone.data.fee_piasters;
  const codFee = BigInt(cartQuote.cod_fee_piasters);
  const total = subtotal - discountAmount + shipping + codFee;
  return {
    ok: true,
    subtotal_piasters: subtotal.toString(),
    discount_piasters: discountAmount.toString(),
    shipping_piasters: shipping.toString(),
    cod_fee_piasters: codFee.toString(),
    total_piasters: total.toString(),
    discount_code: appliedCode,
    shipping_name:
      parsed.data.locale === "ar" ? zone.data.name_ar : zone.data.name_en,
  };
}
