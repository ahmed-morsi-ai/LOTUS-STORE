"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { egyptPhoneSchema } from "@/modules/checkout/phone";

const trackingInputSchema = z.object({
  order_number: z.string().trim().toUpperCase().regex(/^LOT-[A-F0-9]{12}$/),
  customer_phone: egyptPhoneSchema,
});

const trackingResultSchema = z.array(
  z.object({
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
    last_updated_at: z.string().datetime({ offset: true }),
    carrier_code: z.string().nullable(),
    tracking_number: z.string().nullable(),
    shipped_at: z.string().datetime({ offset: true }).nullable(),
    delivered_at: z.string().datetime({ offset: true }).nullable(),
    status_timeline: z.array(
      z.object({
        from_status: z.enum([
          "pending_confirmation",
          "confirmed",
          "processing",
          "shipped",
          "delivered",
          "cancelled",
          "returned",
        ]).nullable(),
        to_status: z.enum([
          "pending_confirmation",
          "confirmed",
          "processing",
          "shipped",
          "delivered",
          "cancelled",
          "returned",
        ]),
        created_at: z.string().datetime({ offset: true }),
      }),
    ),
  }),
);

export type TrackingState =
  | { status: "idle" }
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "unavailable" }
  | {
      status: "found";
      order_number: string;
      order_status: z.infer<typeof trackingResultSchema>[number]["status"];
      payment_status: z.infer<
        typeof trackingResultSchema
      >[number]["payment_status"];
      shipment_status: z.infer<
        typeof trackingResultSchema
      >[number]["shipment_status"];
      last_updated_at: string;
      carrier_code: string | null;
      tracking_number: string | null;
      shipped_at: string | null;
      delivered_at: string | null;
      status_timeline: z.infer<
        typeof trackingResultSchema
      >[number]["status_timeline"];
    };

export async function trackOrder(
  _previousState: TrackingState,
  formData: FormData,
): Promise<TrackingState> {
  const parsed = trackingInputSchema.safeParse({
    order_number: formData.get("order_number"),
    customer_phone: formData.get("customer_phone"),
  });
  if (!parsed.success) {
    return { status: "invalid" };
  }
  if (!isPublicSupabaseConfigured()) {
    return { status: "unavailable" };
  }

  const supabase = await createClient();
  const result = await supabase.rpc("track_order", {
    p_order_number: parsed.data.order_number,
    p_customer_phone: parsed.data.customer_phone,
  });
  if (result.error) {
    console.error("Public order tracking request failed", result.error);
    return { status: "unavailable" };
  }

  const tracking = trackingResultSchema.safeParse(result.data ?? []);
  if (!tracking.success) {
    console.error("Invalid public order tracking response", tracking.error);
    return { status: "unavailable" };
  }

  const order = tracking.data[0];
  if (!order) {
    return { status: "not_found" };
  }

  return {
    status: "found",
    order_number: order.order_number,
    order_status: order.status,
    payment_status: order.payment_status,
    shipment_status: order.shipment_status,
    last_updated_at: order.last_updated_at,
    carrier_code: order.carrier_code,
    tracking_number: order.tracking_number,
    shipped_at: order.shipped_at,
    delivered_at: order.delivered_at,
    status_timeline: order.status_timeline,
  };
}
