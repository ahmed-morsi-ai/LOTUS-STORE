import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { parseEgpToPiasters } from "@/modules/admin/money";
import type { AdminSupabaseClient } from "@/lib/auth/admin";
import { mapBostaState } from "@/modules/shipping/bosta/client";

export const bostaEventInputSchema = z.object({
  deliveryId: z.string().trim().min(1).max(240),
  trackingNumber: z.string().trim().min(1).max(160).nullable(),
  businessReference: z.string().trim().regex(/^LOT-[A-F0-9]{12}$/),
  state: z.number().int(),
  type: z.string().trim().max(80).nullable(),
  timestamp: z.string().trim().min(1).max(120),
  codEgp: z.string().regex(/^\d+(?:\.\d{1,2})?$/).nullable(),
  exceptionCode: z.string().trim().max(120).nullable(),
});

export type BostaEventInput = z.infer<typeof bostaEventInputSchema>;

export function prepareBostaEvent(inputValue: unknown) {
  const parsed = bostaEventInputSchema.safeParse(inputValue);
  if (!parsed.success) return null;
  const input = parsed.data;
  const state = mapBostaState(input.state, input.type ?? undefined);
  const codPiasters = input.codEgp === null
    ? null
    : parseEgpToPiasters(input.codEgp);
  if (input.codEgp !== null && codPiasters === null) return null;
  const safeSummary = input.exceptionCode
    ? { exceptionCode: input.exceptionCode }
    : {};
  const digestInput = JSON.stringify({
    deliveryId: input.deliveryId,
    trackingNumber: input.trackingNumber,
    businessReference: input.businessReference,
    state: state.code,
    type: input.type,
    timestamp: input.timestamp,
    codPiasters: codPiasters?.toString() ?? null,
    safeSummary,
  });
  return {
    ...input,
    mappedState: state,
    codPiasters: codPiasters?.toString() ?? null,
    safeSummary,
    payloadDigest: createHash("sha256").update(digestInput).digest("hex"),
    idempotencyKey: `${input.deliveryId}:${state.code}:${input.timestamp}`,
  };
}

export async function processBostaEvent(
  supabase: Pick<AdminSupabaseClient, "rpc">,
  inputValue: unknown,
) {
  const event = prepareBostaEvent(inputValue);
  if (!event) return { ok: false as const, code: "invalid" as const };
  const { data, error } = await supabase.rpc("process_bosta_shipment_event", {
    p_delivery_id: event.deliveryId,
    p_tracking_number: event.trackingNumber,
    p_business_reference: event.businessReference,
    p_state_code: event.mappedState.code,
    p_state_label: event.mappedState.label,
    p_event_type: event.type,
    p_event_timestamp: event.timestamp,
    p_cod_piasters: event.codPiasters,
    p_payload_digest: event.payloadDigest,
    p_idempotency_key: event.idempotencyKey,
    p_safe_summary: event.safeSummary,
  });
  if (error) {
    console.error("Bosta event processing failed", error);
    return { ok: false as const, code: "unavailable" as const };
  }
  const result = z.array(z.object({
    duplicate: z.boolean(),
    order_id: z.string().uuid(),
    order_locale: z.enum(["ar", "en"]),
    resulting_order_status: z.string(),
    resulting_shipment_status: z.string(),
  })).safeParse(data);
  if (!result.success || result.data.length !== 1) {
    console.error("Invalid Bosta event processing response", result.success ? result.data : result.error);
    return { ok: false as const, code: "unavailable" as const };
  }
  return { ok: true as const, ...result.data[0] };
}
