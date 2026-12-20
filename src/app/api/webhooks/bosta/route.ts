import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { verifyBostaWebhookAuthorization } from "@/modules/shipping/bosta/client";
import { processBostaEvent } from "@/modules/shipping/bosta/events";

const webhookPayloadSchema = z.object({
  _id: z.string().min(1).max(240),
  trackingNumber: z.string().min(1).max(160).optional(),
  businessReference: z.string().regex(/^LOT-[A-F0-9]{12}$/),
  state: z.union([
    z.number().int().safe(),
    z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().safe()),
    z.object({ code: z.union([z.number().int().safe(), z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().safe())]) }),
  ]),
  type: z.string().max(80).optional(),
  cod: z.union([z.number(), z.string()]).optional(),
  exceptionCode: z.string().max(120).optional(),
  timeStamp: z.union([z.string().min(1).max(120), z.number().finite()]),
});

export async function POST(request: Request) {
  const secret = process.env.BOSTA_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Webhook secret is not configured" }, { status: 503 });
  }
  if (!verifyBostaWebhookAuthorization(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 32768) {
    return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  }
  let body: unknown;
  try {
    const bodyText = await request.text();
    if (new TextEncoder().encode(bodyText).byteLength > 32768) {
      return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
    }
    body = JSON.parse(bodyText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = webhookPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid Bosta event" }, { status: 400 });
  }
  const codEgp = parsed.data.cod === undefined
    ? null
    : String(parsed.data.cod);
  const state = typeof parsed.data.state === "object"
    ? parsed.data.state.code
    : parsed.data.state;
  const timestamp = String(parsed.data.timeStamp);
  const elevated = getServiceRoleClient();
  if (!elevated.configured) {
    return NextResponse.json({ error: "Webhook storage is unavailable" }, { status: 503 });
  }
  const result = await processBostaEvent(elevated.client, {
    deliveryId: parsed.data._id,
    trackingNumber: parsed.data.trackingNumber ?? null,
    businessReference: parsed.data.businessReference,
    state,
    type: parsed.data.type ?? null,
    timestamp,
    codEgp,
    exceptionCode: parsed.data.exceptionCode ?? null,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.code }, { status: result.code === "invalid" ? 400 : 503 });
  }
  if (!result.duplicate) {
    revalidatePath(`/${result.order_locale}/admin/orders`, "page");
    revalidatePath(`/${result.order_locale}/admin/orders/[orderId]`, "page");
    revalidatePath(`/${result.order_locale}/account/orders/[orderNumber]`, "page");
  }
  return NextResponse.json({ ok: true, duplicate: result.duplicate });
}
