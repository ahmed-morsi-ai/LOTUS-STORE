import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { mapBostaState } from "@/modules/shipping/bosta/client";

const payloadSchema = z.object({
  _id: z.string().min(1),
  trackingNumber: z.string().min(1).optional(),
  businessReference: z.string().min(1),
  state: z.union([z.number(), z.string()]),
  type: z.string().optional(),
  cod: z.number().optional(),
  exceptionCode: z.string().optional(),
  timeStamp: z.union([z.string(), z.number()]).optional(),
});

export async function POST(request: Request) {
  const secret = process.env.BOSTA_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook secret not configured" }, { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = Buffer.from(authorization);
  const expected = Buffer.from(secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = payloadSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const timestamp = parsed.data.timeStamp?.toString() ?? "unknown";
  const idempotencyKey = `${parsed.data._id}:${parsed.data.state}:${timestamp}`;
  const digest = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
  const elevated = getServiceRoleClient();
  if (!elevated.configured) return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  const supabase = elevated.client;
  const existing = await supabase
    .from("shipment_events")
    .select("id")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existing.error) return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  if (existing.data) return NextResponse.json({ ok: true, duplicate: true });
  const mapped = mapBostaState(Number(parsed.data.state), parsed.data.type);
  const order = await supabase
    .from("orders")
    .select("id")
    .eq("order_number", parsed.data.businessReference)
    .maybeSingle();
  if (order.error || !order.data) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const shipment = await supabase
    .from("shipments")
    .select("id")
    .eq("order_id", order.data.id)
    .maybeSingle();
  const event = await supabase.from("shipment_events").insert({
    shipment_id: shipment.data?.id ?? null,
    order_id: order.data.id,
    delivery_id: parsed.data._id,
    state_code: mapped.code,
    state_label: mapped.label,
    event_type: parsed.data.type ?? null,
    timestamp,
    payload_digest: digest,
    idempotency_key: idempotencyKey,
    raw_payload: parsed.data,
  });
  if (event.error) return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  if (shipment.data) {
    await supabase.from("shipments").update({
      provider: "bosta",
      external_delivery_id: parsed.data._id,
      tracking_number: parsed.data.trackingNumber ?? undefined,
      business_reference: parsed.data.businessReference,
      state_code: mapped.code,
      state_label: mapped.label,
      cod_piasters: parsed.data.cod !== undefined ? BigInt(Math.round(parsed.data.cod * 100)) : undefined,
      raw_status_summary: parsed.data,
      last_synced_at: new Date().toISOString(),
    }).eq("id", shipment.data.id);
  }
  return NextResponse.json({ ok: true });
}
