import "server-only";

import { z } from "zod";
import { resolveProductPurchaseGate } from "@/lib/fragrance-gate";
import { createClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { cartLinesSchema } from "@/modules/cart/cart-state";

const quoteInputSchema = z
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
  })
  .strict();

const variantSchema = z.object({
  id: z.string().uuid(),
  product_id: z.string().uuid(),
  sku: z.string().min(1),
  size_label: z.string().nullable(),
  volume_ml: z.number().positive().nullable(),
  price_piasters: z.number().int().safe().nonnegative(),
  is_active: z.boolean(),
  attributes: z.record(z.string(), z.unknown()),
});

const productSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  department: z.enum(["fashion", "fragrance"]),
  name_ar: z.string().min(1),
  name_en: z.string().min(1),
  can_purchase: z.boolean(),
});

const inventorySchema = z.object({
  variant_id: z.string().uuid(),
  on_hand: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
});

const integerPiastersSchema = z
  .union([
    z.number().int().safe().nonnegative(),
    z.string().regex(/^\d+$/),
  ])
  .transform(String);

const siteSettingsSchema = z.object({
  show_prices: z.boolean(),
  cod_enabled: z.boolean(),
  online_payments_enabled: z.boolean(),
  maintenance_mode: z.boolean(),
  cod_fee_piasters: integerPiastersSchema,
  free_shipping_threshold_piasters: integerPiastersSchema.nullable(),
});

const colorSchema = z.string().trim().min(1).max(120);

export type CartQuoteItem = Readonly<{
  variant_id: string;
  quantity: number;
  status: "available" | "removed" | "out_of_stock" | "fragrance_locked";
  product_name: string | null;
  product_slug: string | null;
  size_label: string | null;
  volume_ml: number | null;
  color: string | null;
  price_piasters: number | null;
  price_changed: boolean;
}>;

export type CartQuoteResult =
  | Readonly<{
      ok: true;
      items: CartQuoteItem[];
      subtotal_piasters: string | null;
      cod_fee_piasters: string;
      free_shipping_threshold_piasters: string | null;
      show_prices: boolean;
      cod_enabled: boolean;
      online_payments_enabled: boolean;
      maintenance_mode: boolean;
    }>
  | Readonly<{ ok: false; reason: "invalid" | "configuration" | "unavailable" }>;

function dataMatches<T>(
  schema: z.ZodType<T>,
  value: unknown,
  resource: string,
): T[] | null {
  const parsed = z.array(schema).safeParse(value ?? []);
  if (!parsed.success) {
    console.error(`Invalid ${resource} response while quoting cart`, parsed.error);
    return null;
  }
  return parsed.data;
}

export async function buildCartQuote(
  input: unknown,
): Promise<CartQuoteResult> {
  const parsedInput = quoteInputSchema.safeParse(input);
  if (!parsedInput.success) {
    return { ok: false, reason: "invalid" };
  }

  const { locale, lines, observedPrices } = parsedInput.data;
  if (lines.length === 0) {
    return {
      ok: true,
      items: [],
      subtotal_piasters: "0",
      cod_fee_piasters: "0",
      free_shipping_threshold_piasters: null,
      show_prices: true,
      cod_enabled: false,
      online_payments_enabled: false,
      maintenance_mode: true,
    };
  }

  const service = getServiceRoleClient();
  if (!service.configured || !isPublicSupabaseConfigured()) {
    return { ok: false, reason: "configuration" };
  }

  const supabase = await createClient();
  const variantIds = lines.map((line) => line.variant_id);
  const [variantsResult, inventoryResult, settingsResult] = await Promise.all([
    supabase
      .from("product_variants")
      .select(
        "id, product_id, sku, size_label, volume_ml, price_piasters, is_active, attributes",
      )
      .in("id", variantIds),
    service.client
      .from("inventory_items")
      .select("variant_id, on_hand, reserved")
      .in("variant_id", variantIds),
    supabase
      .from("site_settings")
      .select(
        "show_prices, cod_enabled, online_payments_enabled, maintenance_mode, cod_fee_piasters, free_shipping_threshold_piasters",
      )
      .eq("id", 1)
      .maybeSingle(),
  ]);

  if (variantsResult.error || inventoryResult.error || settingsResult.error) {
    console.error("Unable to load authoritative cart data", {
      variants: variantsResult.error,
      inventory: inventoryResult.error,
      settings: settingsResult.error,
    });
    return { ok: false, reason: "unavailable" };
  }

  const variants = dataMatches(variantSchema, variantsResult.data, "variant");
  const inventory = dataMatches(
    inventorySchema,
    inventoryResult.data,
    "inventory",
  );
  const settingsResultParsed = siteSettingsSchema.safeParse(settingsResult.data);
  if (!variants || !inventory || !settingsResultParsed.success) {
    if (!settingsResultParsed.success) {
      console.error(
        "Invalid site settings response while quoting cart",
        settingsResultParsed.error,
      );
    }
    return { ok: false, reason: "unavailable" };
  }

  const productIds = [...new Set(variants.map((variant) => variant.product_id))];
  const productsResult = await supabase
    .from("storefront_products")
    .select("id, slug, department, name_ar, name_en, can_purchase")
    .in("id", productIds);

  if (productsResult.error) {
    console.error("Unable to load published products for cart quote", productsResult.error);
    return { ok: false, reason: "unavailable" };
  }

  const products = dataMatches(
    productSchema,
    productsResult.data,
    "published product",
  );
  if (!products) {
    return { ok: false, reason: "unavailable" };
  }

  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  const inventoryByVariantId = new Map(
    inventory.map((item) => [item.variant_id, item]),
  );
  const productById = new Map(products.map((product) => [product.id, product]));
  const observedPriceById = new Map(
    observedPrices.map((item) => [item.variant_id, item.price_piasters]),
  );
  const settings = settingsResultParsed.data;

  const items = lines.map((line): CartQuoteItem => {
    const variant = variantById.get(line.variant_id);
    if (!variant || !variant.is_active) {
      return {
        ...line,
        status: "removed",
        product_name: null,
        product_slug: null,
        size_label: null,
        volume_ml: null,
        color: null,
        price_piasters: null,
        price_changed: false,
      };
    }

    const product = productById.get(variant.product_id);
    if (!product) {
      return {
        ...line,
        status: "removed",
        product_name: null,
        product_slug: null,
        size_label: variant.size_label,
        volume_ml: variant.volume_ml,
        color: null,
        price_piasters: null,
        price_changed: false,
      };
    }

    const { canPurchase, fragranceLocked } = resolveProductPurchaseGate(
      product.department,
      product.can_purchase,
    );
    const stock = inventoryByVariantId.get(variant.id);
    const availableQuantity = stock
      ? Math.max(0, stock.on_hand - stock.reserved)
      : 0;
    const colorField = locale === "ar" ? "color_ar" : "color_en";
    const colorResult = colorSchema.safeParse(variant.attributes[colorField]);
    const priceChanged =
      observedPriceById.has(variant.id) &&
      observedPriceById.get(variant.id) !== variant.price_piasters;
    const status = fragranceLocked
      ? "fragrance_locked"
      : !canPurchase
        ? "removed"
        : availableQuantity < line.quantity
          ? "out_of_stock"
          : "available";

    return {
      ...line,
      status,
      product_name: locale === "ar" ? product.name_ar : product.name_en,
      product_slug: product.slug,
      size_label: variant.size_label,
      volume_ml: variant.volume_ml,
      color: colorResult.success ? colorResult.data : null,
      price_piasters: settings.show_prices ? variant.price_piasters : null,
      price_changed: priceChanged,
    };
  });

  const subtotal =
    settings.show_prices &&
    items.every(
      (item) => item.status === "available" && item.price_piasters !== null,
    )
      ? items
          .reduce(
            (sum, item) =>
              sum +
              BigInt(item.price_piasters ?? 0) * BigInt(item.quantity),
            BigInt(0),
          )
          .toString()
      : null;

  return {
    ok: true,
    items,
    subtotal_piasters: subtotal,
    cod_fee_piasters: settings.cod_fee_piasters,
    free_shipping_threshold_piasters:
      settings.free_shipping_threshold_piasters,
    show_prices: settings.show_prices,
    cod_enabled: settings.cod_enabled,
    online_payments_enabled: settings.online_payments_enabled,
    maintenance_mode: settings.maintenance_mode,
  };
}
