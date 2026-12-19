import "server-only";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const accountOrderSchema = z.object({
  id: z.string().uuid(),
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
  payment_status: z.enum([
    "pending",
    "authorized",
    "paid",
    "failed",
    "partially_refunded",
    "refunded",
  ]),
  shipment_status: z.enum([
    "not_fulfilled",
    "ready",
    "shipped",
    "delivered",
    "exception",
    "returned",
    "cancelled",
  ]),
  total_piasters: z
    .union([
      z.number().int().safe().nonnegative(),
      z.string().regex(/^\d+$/),
    ])
    .transform(String),
  created_at: z.string().datetime({ offset: true }),
});

const accountOrderItemSchema = z.object({
  sku_snapshot: z.string(),
  product_name_ar_snapshot: z.string(),
  product_name_en_snapshot: z.string(),
  quantity: z.number().int().min(1).max(99),
  unit_price_piasters: z
    .union([
      z.number().int().safe().nonnegative(),
      z.string().regex(/^\d+$/),
    ])
    .transform(String),
  line_total_piasters: z
    .union([
      z.number().int().safe().nonnegative(),
      z.string().regex(/^\d+$/),
    ])
    .transform(String),
});

export type AccountOrder = z.infer<typeof accountOrderSchema>;
export type AccountOrderItem = z.infer<typeof accountOrderItemSchema>;

export async function requireAccountClient(
  locale: "ar" | "en",
  nextPath: string,
) {
  if (!isPublicSupabaseConfigured()) {
    return { status: "not_configured" as const };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    console.error("Unable to verify customer account session", error);
    return { status: "unavailable" as const };
  }
  if (!data.user) {
    redirect(
      `/${locale}/auth/login?next=${encodeURIComponent(nextPath)}`,
    );
  }

  return { status: "ready" as const, supabase, user: data.user };
}

export async function loadAccountOrders(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
) {
  const result = await supabase
    .from("orders")
    .select(
      "id, order_number, status, payment_status, shipment_status, total_piasters, created_at",
    )
    .eq("customer_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (result.error) {
    console.error("Unable to load customer orders", result.error);
    return { ok: false as const };
  }
  const parsed = z.array(accountOrderSchema).safeParse(result.data ?? []);
  if (!parsed.success) {
    console.error("Invalid customer order response", parsed.error);
    return { ok: false as const };
  }
  return { ok: true as const, orders: parsed.data };
}

export async function loadAccountOrder(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  orderNumber: string,
) {
  const orderResult = await supabase
    .from("orders")
    .select(
      "id, order_number, status, payment_status, shipment_status, total_piasters, created_at",
    )
    .eq("customer_user_id", userId)
    .eq("order_number", orderNumber)
    .maybeSingle();
  if (orderResult.error) {
    console.error("Unable to load customer order", orderResult.error);
    return { status: "unavailable" as const };
  }
  if (!orderResult.data) {
    return { status: "not_found" as const };
  }

  const order = accountOrderSchema.safeParse(orderResult.data);
  if (!order.success) {
    console.error("Invalid customer order response", order.error);
    return { status: "unavailable" as const };
  }

  const itemsResult = await supabase
    .from("order_items")
    .select(
      "sku_snapshot, product_name_ar_snapshot, product_name_en_snapshot, quantity, unit_price_piasters, line_total_piasters",
    )
    .eq("order_id", order.data.id)
    .order("created_at", { ascending: true });
  if (itemsResult.error) {
    console.error("Unable to load customer order items", itemsResult.error);
    return { status: "unavailable" as const };
  }

  const items = z
    .array(accountOrderItemSchema)
    .safeParse(itemsResult.data ?? []);
  if (!items.success) {
    console.error("Invalid customer order items response", items.error);
    return { status: "unavailable" as const };
  }

  return { status: "ready" as const, order: order.data, items: items.data };
}
