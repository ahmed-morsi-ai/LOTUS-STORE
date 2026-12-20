"use server";

import { z } from "zod";
import { requireAdminRole } from "@/lib/auth/admin";
import { revalidatePath } from "next/cache";
import { createBostaDelivery, terminateBostaDelivery } from "@/modules/shipping/bosta/client";

const localeSchema = z.enum(["ar", "en"]);

async function access(localeValue: unknown, roles: readonly ("owner" | "fulfillment_operator" | "support")[] = ["owner", "fulfillment_operator"]) {
  const locale = localeSchema.safeParse(localeValue);
  if (!locale.success) return null;
  const result = await requireAdminRole([...roles], locale.data);
  return result.status === "authorized" ? result : null;
}

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function transitionOrderAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const id = z.string().uuid().safeParse(formString(formData, "order_id"));
  const status = z.enum(["pending_confirmation", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"]).safeParse(formString(formData, "status"));
  if (!id.success || !status.success) return { ok: false as const, code: "invalid" as const };
  const result = await accessData.supabase.rpc("transition_order_status", { p_order_id: id.data, p_new_status: status.data, p_reason: formString(formData, "reason") || null });
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidatePath(`/${accessData.locale}/admin/orders`, "page");
  revalidatePath(`/${accessData.locale}/admin/orders/[orderId]`, "page");
  revalidatePath(`/${accessData.locale}/account/orders`, "page");
  return { ok: true as const };
}

export async function sendOrderToBostaAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const id = z.string().uuid().safeParse(formString(formData, "order_id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const order = await accessData.supabase.from("orders").select("id, order_number, customer_name, customer_phone, shipping_address, total_piasters").eq("id", id.data).maybeSingle();
  if (order.error || !order.data) return { ok: false as const, code: "unavailable" as const };
  const address = order.data.shipping_address as Record<string, unknown>;
  const city = typeof address.city === "string" ? address.city : "";
  const addressLine = typeof address.address === "string" ? address.address : "";
  const items = await accessData.supabase.from("order_items").select("quantity").eq("order_id", id.data);
  if (items.error) return { ok: false as const, code: "unavailable" as const };
  const count = items.data?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  try {
    const delivery = await createBostaDelivery({
      orderNumber: order.data.order_number,
      receiverName: order.data.customer_name,
      receiverPhone: order.data.customer_phone,
      city,
      address: addressLine,
      packageType: "MEDIUM",
      packageDescription: `${count} LOTUS item(s)`,
      itemsCount: count,
      codPiasters: BigInt(String(order.data.total_piasters)),
      allowToOpenPackage: false,
      deliveryImages: [],
    });
    const shipment = await accessData.supabase.from("shipments").upsert({
      order_id: id.data,
      provider: "bosta",
      external_delivery_id: delivery.deliveryId,
      tracking_number: delivery.trackingNumber,
      business_reference: order.data.order_number,
      package_type: "MEDIUM",
      allow_to_open_package: false,
      cod_piasters: Number(order.data.total_piasters),
      status: "ready",
      updated_by: accessData.userId,
    }, { onConflict: "order_id" });
    if (shipment.error) return { ok: false as const, code: "unavailable" as const };
  } catch (error) {
    console.error("Bosta delivery creation failed", error);
    return { ok: false as const, code: "invalid" as const };
  }
  revalidatePath(`/${accessData.locale}/admin/orders`, "page");
  revalidatePath(`/${accessData.locale}/admin/orders/[orderId]`, "page");
  return { ok: true as const };
}

export async function terminateOrderShipmentAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const id = z.string().uuid().safeParse(formString(formData, "order_id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const shipment = await accessData.supabase.from("shipments").select("external_delivery_id").eq("order_id", id.data).maybeSingle();
  if (shipment.error || !shipment.data?.external_delivery_id) return { ok: false as const, code: "unavailable" as const };
  try {
    await terminateBostaDelivery(shipment.data.external_delivery_id);
  } catch (error) {
    console.error("Bosta shipment termination failed", error);
    return { ok: false as const, code: "invalid" as const };
  }
  revalidatePath(`/${accessData.locale}/admin/orders`, "page");
  revalidatePath(`/${accessData.locale}/admin/orders/[orderId]`, "page");
  return { ok: true as const };
}

function formString(formData: FormData, key: string) {
  return text(formData, key).trim();
}
