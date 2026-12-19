"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { buildCartQuote } from "@/modules/cart/quote-server";
import { cartLinesSchema } from "@/modules/cart/cart-state";
import { buildCheckoutQuote } from "@/modules/checkout/quote-server";
import { egyptPhoneSchema } from "@/modules/checkout/phone";

const checkoutSubmissionSchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    idempotency_key: z.string().uuid(),
    customer_name: z.string().trim().min(2).max(160),
    customer_phone: egyptPhoneSchema,
    customer_email: z
      .union([z.string().trim().email().max(320), z.literal("")])
      .transform((email) => (email ? email.toLowerCase() : null)),
    governorate_code: z.string().trim().toLowerCase().min(1).max(80),
    city: z.string().trim().min(1).max(160),
    area: z.string().trim().min(1).max(160),
    street: z.string().trim().min(1).max(300),
    building: z.string().trim().max(100),
    floor: z.string().trim().max(40),
    apartment: z.string().trim().max(40),
    delivery_notes: z.string().trim().max(500),
    discount_code: z
      .string()
      .trim()
      .max(64)
      .transform((code) => code.toUpperCase()),
    lines: cartLinesSchema,
    observed_prices: z.array(
      z.object({
        variant_id: z.string().uuid(),
        price_piasters: z.number().int().safe().nonnegative(),
      }),
    ),
  })
  .strict();

const rpcResultSchema = z.array(
  z.object({
    order_number: z.string().regex(/^LOT-[A-F0-9]{12}$/),
    order_status: z.enum([
      "pending_confirmation",
      "confirmed",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
      "returned",
    ]),
    total_piasters: z
      .union([
        z.number().int().safe().nonnegative(),
        z.string().regex(/^\d+$/),
      ])
      .transform(String),
  }),
);

const existingOrderSchema = z.object({
  id: z.string().uuid(),
  customer_user_id: z.string().uuid().nullable(),
  order_number: z.string().regex(/^LOT-[A-F0-9]{12}$/),
  status: z.enum([
    "pending_confirmation",
    "confirmed",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
    "returned",
  ]),
  total_piasters: z
    .union([
      z.number().int().safe().nonnegative(),
      z.string().regex(/^\d+$/),
    ])
    .transform(String),
  customer_name: z.string(),
  customer_phone_normalized: z.string(),
  customer_email: z.string().nullable(),
  shipping_address: z.record(z.string(), z.unknown()),
  locale: z.enum(["ar", "en"]),
  discount_code_snapshot: z.string().nullable(),
});

const existingOrderItemSchema = z.object({
  variant_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
});

export type PlaceOrderState =
  | { status: "idle" }
  | {
      status:
        | "invalid"
        | "configuration"
        | "unavailable"
        | "items_unavailable"
        | "price_changed"
        | "invalid_shipping"
        | "invalid_discount"
        | "payment_disabled"
        | "idempotency_conflict";
    };

function parseJsonField(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string" || value.length > 30000) {
    return null;
  }
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function mapQuoteError(
  reason: string,
): Exclude<PlaceOrderState, { status: "idle" }>["status"] {
  if (
    reason === "configuration" ||
    reason === "items_unavailable" ||
    reason === "price_changed" ||
    reason === "invalid_shipping" ||
    reason === "invalid_discount" ||
    reason === "payment_disabled"
  ) {
    return reason;
  }
  return "unavailable";
}

function mapRpcError(message: string) {
  if (message.includes("Cash on delivery is not enabled")) {
    return "payment_disabled" as const;
  }
  if (message.includes("Discount code is not valid")) {
    return "invalid_discount" as const;
  }
  if (message.includes("Delivery is not configured")) {
    return "invalid_shipping" as const;
  }
  if (message.includes("Idempotency key is already associated")) {
    return "idempotency_conflict" as const;
  }
  if (message.includes("Order account ownership conflict")) {
    return "idempotency_conflict" as const;
  }
  if (
    message.includes("Requested quantity is no longer available") ||
    message.includes("not available for purchase") ||
    message.includes("product variants are unavailable") ||
    message.includes("Fragrance sales are not enabled")
  ) {
    return "items_unavailable" as const;
  }
  return "unavailable" as const;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) =>
      left.localeCompare(right),
    );
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function isSameSubmission(
  order: z.infer<typeof existingOrderSchema>,
  items: z.infer<typeof existingOrderItemSchema>[],
  data: z.infer<typeof checkoutSubmissionSchema>,
  shippingAddress: Record<string, string>,
) {
  const expectedItems = data.lines
    .map((line) => ({
      variant_id: line.variant_id,
      quantity: line.quantity,
    }))
    .sort((left, right) => left.variant_id.localeCompare(right.variant_id));
  const savedItems = items
    .map((item) => ({
      variant_id: item.variant_id,
      quantity: item.quantity,
    }))
    .sort((left, right) => left.variant_id.localeCompare(right.variant_id));

  return (
    order.customer_name === data.customer_name &&
    order.customer_phone_normalized === data.customer_phone &&
    order.customer_email === data.customer_email &&
    order.locale === data.locale &&
    order.discount_code_snapshot === (data.discount_code || null) &&
    stableJson(order.shipping_address) === stableJson(shippingAddress) &&
    stableJson(savedItems) === stableJson(expectedItems)
  );
}

async function setConfirmationAndRedirect(
  locale: "ar" | "en",
  order: {
    order_number: string;
    order_status: string;
    total_piasters: string;
  },
): Promise<never> {
  const cookieStore = await cookies();
  cookieStore.set(
    "lotus_order_confirmation",
    JSON.stringify(order),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 15 * 60,
      path: `/${locale}/checkout/confirmation`,
    },
  );
  redirect(`/${locale}/checkout/confirmation`);
}

export async function placeOrder(
  _previousState: PlaceOrderState,
  formData: FormData,
): Promise<PlaceOrderState> {
  const parsed = checkoutSubmissionSchema.safeParse({
    locale: formData.get("locale"),
    idempotency_key: formData.get("idempotency_key"),
    customer_name: formData.get("customer_name"),
    customer_phone: formData.get("customer_phone"),
    customer_email: formData.get("customer_email") ?? "",
    governorate_code: formData.get("governorate_code"),
    city: formData.get("city"),
    area: formData.get("area"),
    street: formData.get("street"),
    building: formData.get("building") ?? "",
    floor: formData.get("floor") ?? "",
    apartment: formData.get("apartment") ?? "",
    delivery_notes: formData.get("delivery_notes") ?? "",
    discount_code: formData.get("discount_code") ?? "",
    lines: parseJsonField(formData.get("cart_lines")),
    observed_prices: parseJsonField(formData.get("observed_prices")),
  });
  if (!parsed.success) {
    return { status: "invalid" };
  }

  const data = parsed.data;
  let customerUserId: string | null = null;
  if (isPublicSupabaseConfigured()) {
    const userClient = await createClient();
    const { data: verified, error: verifyError } =
      await userClient.auth.getUser();
    if (verifyError && verifyError.name !== "AuthSessionMissingError") {
      console.error("Unable to verify checkout customer session", verifyError);
      return { status: "unavailable" };
    }
    customerUserId = verified.user?.id ?? null;
  }

  const service = getServiceRoleClient();
  if (!service.configured) {
    return { status: "configuration" };
  }

  const shippingAddress = {
    governorate_code: data.governorate_code,
    city: data.city,
    area: data.area,
    address_line_1: data.street,
    building: data.building,
    floor: data.floor,
    apartment: data.apartment,
    delivery_notes: data.delivery_notes,
  };
  const existingResult = await service.client
    .from("orders")
    .select(
      "id, customer_user_id, order_number, status, total_piasters, customer_name, customer_phone_normalized, customer_email, shipping_address, locale, discount_code_snapshot",
    )
    .eq("idempotency_key", data.idempotency_key)
    .maybeSingle();

  if (existingResult.error) {
    console.error("Unable to check checkout idempotency", existingResult.error);
    return { status: "unavailable" };
  }

  if (existingResult.data) {
    const existing = existingOrderSchema.safeParse(existingResult.data);
    if (!existing.success) {
      console.error("Invalid stored idempotent order", existing.error);
      return { status: "unavailable" };
    }

    const itemsResult = await service.client
      .from("order_items")
      .select("variant_id, quantity")
      .eq("order_id", existing.data.id);
    if (itemsResult.error) {
      console.error("Unable to verify stored idempotent order items", itemsResult.error);
      return { status: "unavailable" };
    }

    const items = z
      .array(existingOrderItemSchema)
      .safeParse(itemsResult.data ?? []);
    if (!items.success) {
      console.error("Invalid stored idempotent order items", items.error);
      return { status: "unavailable" };
    }
    if (existing.data.customer_user_id !== customerUserId) {
      return { status: "idempotency_conflict" };
    }

    if (!isSameSubmission(existing.data, items.data, data, shippingAddress)) {
      return { status: "idempotency_conflict" };
    }

    return await setConfirmationAndRedirect(data.locale, {
      order_number: existing.data.order_number,
      order_status: existing.data.status,
      total_piasters: existing.data.total_piasters,
    });
  }

  const quoteInput = {
    locale: data.locale,
    lines: data.lines,
    observedPrices: data.observed_prices,
    governorate_code: data.governorate_code,
    discount_code: data.discount_code || null,
  };
  const quote = await buildCheckoutQuote(quoteInput);
  if (!quote.ok) {
    return { status: mapQuoteError(quote.reason) };
  }

  const cartQuote = await buildCartQuote({
    locale: data.locale,
    lines: data.lines,
    observedPrices: data.observed_prices,
  });
  if (
    !cartQuote.ok ||
    cartQuote.items.some((item) => item.status !== "available") ||
    cartQuote.items.some((item) => item.price_changed) ||
    !cartQuote.cod_enabled ||
    cartQuote.maintenance_mode
  ) {
    return {
      status:
        cartQuote.ok && cartQuote.items.some((item) => item.price_changed)
          ? "price_changed"
          : cartQuote.ok && !cartQuote.cod_enabled
            ? "payment_disabled"
            : cartQuote.ok && cartQuote.maintenance_mode
              ? "unavailable"
              : "items_unavailable",
    };
  }

  const orderArgs = {
    p_idempotency_key: data.idempotency_key,
    p_customer_name: data.customer_name,
    p_customer_phone: data.customer_phone,
    p_customer_email: data.customer_email,
    p_shipping_address: shippingAddress,
    p_locale: data.locale,
    p_items: data.lines,
    p_discount_code: data.discount_code || null,
  };
  const result = customerUserId
    ? await service.client.rpc("create_customer_order", {
        ...orderArgs,
        p_customer_user_id: customerUserId,
      })
    : await service.client.rpc("create_order", orderArgs);

  if (result.error) {
    console.error("Atomic order creation failed", result.error);
    return { status: mapRpcError(result.error.message) };
  }

  const orderResult = rpcResultSchema.safeParse(result.data);
  if (!orderResult.success || orderResult.data.length !== 1) {
    console.error(
      "Invalid order creation RPC response",
      orderResult.success ? result.data : orderResult.error,
    );
    return { status: "unavailable" };
  }

  const order = orderResult.data[0];
  return await setConfirmationAndRedirect(data.locale, {
      order_number: order.order_number,
      order_status: order.order_status,
      total_piasters: order.total_piasters,
    });
}
