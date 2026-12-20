"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdminRole, type AdminRole } from "@/lib/auth/admin";
import {
  MAX_POSTGRES_BIGINT,
  MAX_VARIANT_PRICE_PIASTERS,
  parseEgpToPiasters,
} from "@/modules/admin/money";
import { operationLocaleSchema } from "@/modules/admin/operations-contract";
import {
  fetchBostaCities,
  fetchBostaCityZones,
  fetchBostaTracking,
  createBostaDelivery,
  terminateBostaDelivery,
  type BostaPackageType,
} from "@/modules/shipping/bosta/client";
import { processBostaEvent } from "@/modules/shipping/bosta/events";

const uuidSchema = z.string().uuid();
function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

async function getAccess(localeValue: unknown, allowedRoles: readonly AdminRole[]) {
  const locale = operationLocaleSchema.safeParse(localeValue);
  if (!locale.success) return { ok: false as const, code: "invalid" as const };
  const result = await requireAdminRole(allowedRoles, locale.data);
  if (result.status === "not_configured") {
    return { ok: false as const, code: "not_configured" as const };
  }
  return { ok: true as const, access: result };
}

function revalidateOperations(locale: "ar" | "en", section: string) {
  revalidatePath(`/${locale}/admin/${section}`, "page");
  revalidatePath(`/${locale}/admin`, "page");
}

function parseBigintText(value: string, allowZero = true) {
  if (!/^\d{1,19}$/.test(value)) return null;
  const parsed = BigInt(value);
  if (parsed > MAX_POSTGRES_BIGINT || (!allowZero && parsed === BigInt(0))) return null;
  return parsed;
}

function parseOptionalEgp(formData: FormData, key: string) {
  const value = formText(formData, key);
  if (!value) return { ok: true as const, value: null };
  const piasters = parseEgpToPiasters(value);
  if (piasters === null || piasters > MAX_VARIANT_PRICE_PIASTERS) {
    return { ok: false as const };
  }
  return { ok: true as const, value: piasters.toString() };
}

function parsePercentBasisPoints(value: string) {
  const normalized = value.trim();
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const basisPoints = BigInt(whole) * BigInt(100) + BigInt((fraction + "00").slice(0, 2));
  return basisPoints > BigInt(0) && basisPoints <= BigInt(10000)
    ? basisPoints.toString()
    : null;
}

function parseOptionalDate(value: string) {
  if (!value) return { ok: true as const, value: null };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return { ok: false as const };
  }
  const parsedDate = new Date(`${value}:00.000Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 16) !== value) {
    return { ok: false as const };
  }
  return { ok: true as const, value: parsedDate.toISOString() };
}

export async function saveDiscountAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner", "catalog_manager"]);
  if (!guard.ok) return guard;
  const access = guard.access;
  const idText = formText(formData, "id");
  const id = idText ? uuidSchema.safeParse(idText) : null;
  const kind = formText(formData, "discount_type");
  const code = formText(formData, "code").toUpperCase();
  const value = kind === "fixed_piasters"
    ? parseEgpToPiasters(formText(formData, "value_egp"))?.toString() ?? null
    : kind === "percentage_basis_points"
      ? parsePercentBasisPoints(formText(formData, "value_percent"))
      : null;
  const maximum = parseOptionalEgp(formData, "max_discount_egp");
  const minimum = parseEgpToPiasters(formText(formData, "minimum_subtotal_egp"));
  const usageLimitText = formText(formData, "usage_limit");
  const usageLimit = usageLimitText ? parseBigintText(usageLimitText, false) : null;
  const startsAt = parseOptionalDate(formText(formData, "starts_at"));
  const endsAt = parseOptionalDate(formText(formData, "ends_at"));
  if (
    (id && !id.success) ||
    !/^[A-Z0-9_-]{2,64}$/.test(code) ||
    value === null ||
    value === "0" ||
    (kind === "fixed_piasters" && BigInt(value) > MAX_VARIANT_PRICE_PIASTERS) ||
    !maximum.ok ||
    minimum === null ||
    minimum > MAX_VARIANT_PRICE_PIASTERS ||
    maximum.value === "0" ||
    (usageLimitText && usageLimit === null) ||
    !startsAt.ok ||
    !endsAt.ok ||
    (startsAt.value && endsAt.value && new Date(endsAt.value) <= new Date(startsAt.value))
  ) return { ok: false as const, code: "invalid" as const };

  const values = {
    code,
    discount_type: kind,
    value,
    max_discount_piasters: maximum.value,
    minimum_subtotal_piasters: minimum.toString(),
    usage_limit: usageLimit?.toString() ?? null,
    starts_at: startsAt.value,
    ends_at: endsAt.value,
    is_active: formText(formData, "is_active") === "true",
  };
  const result = id
    ? await access.supabase.from("discount_codes").update(values).eq("id", id.data).select("id").maybeSingle()
    : await access.supabase.from("discount_codes").insert({ ...values, created_by: access.userId }).select("id").single();
  if (result.error) {
    console.error("Discount mutation failed", result.error);
    return { ok: false as const, code: result.error.code === "23505" ? "duplicate" as const : "unavailable" as const };
  }
  if (!result.data) return { ok: false as const, code: "missing" as const };
  revalidateOperations(access.locale, "discounts");
  return { ok: true as const };
}

export async function deleteDiscountAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner", "catalog_manager"]);
  if (!guard.ok) return guard;
  const id = uuidSchema.safeParse(formText(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const result = await guard.access.supabase.from("discount_codes").delete().eq("id", id.data).select("id").maybeSingle();
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  if (!result.data) return { ok: false as const, code: "missing" as const };
  revalidateOperations(guard.access.locale, "discounts");
  return { ok: true as const };
}

export async function saveExpenseAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const idText = formText(formData, "id");
  const id = idText ? uuidSchema.safeParse(idText) : null;
  const amount = parseEgpToPiasters(formText(formData, "amount_egp"));
  const description = formText(formData, "description");
  const category = formText(formData, "category");
  const incurredOn = formText(formData, "incurred_on");
  if (
    (id && !id.success) ||
    !amount || amount === BigInt(0) || amount > MAX_POSTGRES_BIGINT ||
    description.length < 1 || description.length > 500 ||
    category.length < 1 || category.length > 100 ||
    formText(formData, "notes").length > 2000 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(incurredOn) ||
    Number.isNaN(Date.parse(`${incurredOn}T00:00:00.000Z`)) ||
    new Date(`${incurredOn}T00:00:00.000Z`).toISOString().slice(0, 10) !== incurredOn
  ) return { ok: false as const, code: "invalid" as const };
  const values = {
    description,
    amount_piasters: amount.toString(),
    category,
    incurred_on: incurredOn,
    notes: formText(formData, "notes") || null,
  };
  const result = id
    ? await guard.access.supabase.from("business_expenses").update(values).eq("id", id.data).select("id").maybeSingle()
    : await guard.access.supabase.from("business_expenses").insert({ ...values, created_by: guard.access.userId }).select("id").single();
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  if (!result.data) return { ok: false as const, code: "missing" as const };
  revalidateOperations(guard.access.locale, "expenses");
  revalidatePath(`/${guard.access.locale}/admin`, "page");
  return { ok: true as const };
}

export async function deleteExpenseAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const id = uuidSchema.safeParse(formText(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const result = await guard.access.supabase.from("business_expenses").delete().eq("id", id.data).select("id").maybeSingle();
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  if (!result.data) return { ok: false as const, code: "missing" as const };
  revalidateOperations(guard.access.locale, "expenses");
  revalidatePath(`/${guard.access.locale}/admin`, "page");
  return { ok: true as const };
}

export async function assignAdminRoleAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const userId = uuidSchema.safeParse(formText(formData, "user_id"));
  const role = z.enum(["owner", "catalog_manager", "fulfillment_operator", "support"]).safeParse(formText(formData, "role"));
  if (!userId.success || !role.success) return { ok: false as const, code: "invalid" as const };
  if (userId.data === guard.access.userId) return { ok: false as const, code: "self_change" as const };
  const result = await guard.access.supabase.rpc("assign_admin_role", {
    p_user_id: userId.data,
    p_role: role.data,
  });
  if (result.error) {
    console.error("Admin role assignment failed", result.error);
    return { ok: false as const, code: result.error.message.includes("last owner") ? "last_owner" as const : "unavailable" as const };
  }
  revalidateOperations(guard.access.locale, "roles");
  return { ok: true as const };
}

export async function removeAdminRoleAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const userId = uuidSchema.safeParse(formText(formData, "user_id"));
  if (!userId.success) return { ok: false as const, code: "invalid" as const };
  if (userId.data === guard.access.userId) return { ok: false as const, code: "self_change" as const };
  const result = await guard.access.supabase.rpc("remove_admin_role", { p_user_id: userId.data });
  if (result.error) {
    console.error("Admin role removal failed", result.error);
    return { ok: false as const, code: result.error.message.includes("last owner") ? "last_owner" as const : "unavailable" as const };
  }
  revalidateOperations(guard.access.locale, "roles");
  return { ok: true as const };
}

export async function saveShippingZoneAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const idText = formText(formData, "id");
  const id = idText ? uuidSchema.safeParse(idText) : null;
  const governorateCode = formText(formData, "governorate_code").toLowerCase();
  const nameAr = formText(formData, "name_ar");
  const nameEn = formText(formData, "name_en");
  const fee = parseEgpToPiasters(formText(formData, "fee_egp"));
  if (
    (id && !id.success) ||
    !/^[a-z0-9_-]{1,80}$/.test(governorateCode) ||
    !nameAr || nameAr.length > 160 || !nameEn || nameEn.length > 160 ||
    fee === null || fee > MAX_VARIANT_PRICE_PIASTERS
  ) return { ok: false as const, code: "invalid" as const };
  const values = {
    governorate_code: governorateCode,
    name_ar: nameAr,
    name_en: nameEn,
    fee_piasters: fee.toString(),
    is_active: formText(formData, "is_active") === "true",
    updated_by: guard.access.userId,
  };
  const result = id
    ? await guard.access.supabase.from("shipping_zones").update(values).eq("id", id.data).select("id").maybeSingle()
    : await guard.access.supabase.from("shipping_zones").insert(values).select("id").single();
  if (result.error) {
    console.error("Shipping zone mutation failed", result.error);
    return { ok: false as const, code: result.error.code === "23505" ? "duplicate" as const : "unavailable" as const };
  }
  if (!result.data) return { ok: false as const, code: "missing" as const };
  revalidateOperations(guard.access.locale, "shipping");
  revalidatePath(`/${guard.access.locale}/checkout`, "page");
  return { ok: true as const };
}

export async function deleteShippingZoneAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const id = uuidSchema.safeParse(formText(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const zone = await guard.access.supabase.from("shipping_zones")
    .select("governorate_code")
    .eq("id", id.data)
    .maybeSingle();
  if (zone.error || !zone.data) return { ok: false as const, code: "unavailable" as const };
  const result = await guard.access.supabase.from("shipping_zones").delete().eq("id", id.data).select("id").maybeSingle();
  if (result.error) {
    console.error("Shipping zone deletion failed", result.error);
    return { ok: false as const, code: result.error.code === "23503" ? "referenced" as const : "unavailable" as const };
  }
  const mappings = await guard.access.supabase.from("shipping_area_mappings")
    .update({ is_active: false })
    .eq("governorate_code", zone.data.governorate_code);
  if (mappings.error) {
    console.error("Shipping zone was deleted but associated mappings could not be disabled", mappings.error);
    return { ok: false as const, code: "zone_deleted_mapping_cleanup_failed" as const };
  }
  revalidateOperations(guard.access.locale, "shipping");
  revalidatePath(`/${guard.access.locale}/checkout`, "page");
  return { ok: true as const };
}

export async function setShippingMappingActiveAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const id = uuidSchema.safeParse(formText(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const mapping = await guard.access.supabase.from("shipping_area_mappings")
    .select("governorate_code")
    .eq("id", id.data)
    .maybeSingle();
  if (mapping.error || !mapping.data) return { ok: false as const, code: "unavailable" as const };
  const isActive = formText(formData, "is_active") === "true";
  if (isActive) {
    const zone = await guard.access.supabase.from("shipping_zones")
      .select("id")
      .eq("governorate_code", mapping.data.governorate_code)
      .maybeSingle();
    if (zone.error || !zone.data) return { ok: false as const, code: "invalid" as const };
  }
  const result = await guard.access.supabase.from("shipping_area_mappings")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  if (!result.data) return { ok: false as const, code: "missing" as const };
  revalidateOperations(guard.access.locale, "shipping");
  return { ok: true as const };
}

export async function syncBostaAreasAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner"]);
  if (!guard.ok) return guard;
  const code = formText(formData, "governorate_code").toLowerCase();
  if (!/^[a-z0-9_-]{1,80}$/.test(code)) return { ok: false as const, code: "invalid" as const };
  try {
    const localZone = await guard.access.supabase.from("shipping_zones")
      .select("name_ar, name_en")
      .eq("governorate_code", code)
      .maybeSingle();
    if (localZone.error || !localZone.data) {
      return { ok: false as const, code: "unavailable" as const };
    }
    const cities = await fetchBostaCities();
    if (cities.demo) return { ok: true as const, demo: true as const, count: 0 };
    const localNames = new Set([localZone.data.name_ar, localZone.data.name_en]
      .map((name) => name.trim().toLocaleLowerCase()));
    const matchingCities = cities.items.filter((city) =>
      localNames.has(city.name.trim().toLocaleLowerCase()),
    );
    if (matchingCities.length === 0) {
      return { ok: false as const, code: "no_matching_city" as const };
    }
    const mappings = [];
    for (const city of matchingCities) {
      const zones = await fetchBostaCityZones(city.id);
      for (const zone of zones.items) {
        if (zone.districts.length === 0) {
          mappings.push({
            governorate_code: code, city_id: city.id, city_name: city.name,
            zone_id: zone.id, zone_name: zone.name, district_id: null,
            district_name: null, is_active: true,
          });
        } else {
          for (const district of zone.districts) mappings.push({
            governorate_code: code, city_id: city.id, city_name: city.name,
            zone_id: zone.id, zone_name: zone.name, district_id: district.id,
            district_name: district.name, is_active: true,
          });
        }
      }
    }
    for (let index = 0; index < mappings.length; index += 500) {
      const { error } = await guard.access.supabase.from("shipping_area_mappings")
        .upsert(mappings.slice(index, index + 500), {
          onConflict: "governorate_code,city_id,zone_id,district_id",
        });
      if (error) {
        console.error("Bosta area mapping save failed", error);
        return { ok: false as const, code: "unavailable" as const };
      }
    }
    revalidateOperations(guard.access.locale, "shipping");
    return { ok: true as const, demo: false as const, count: mappings.length };
  } catch (error) {
    console.error("Bosta area sync failed", error);
    return { ok: false as const, code: "bosta_unavailable" as const };
  }
}

export async function transitionOrderAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner", "fulfillment_operator"]);
  if (!guard.ok) return guard;
  const id = uuidSchema.safeParse(formText(formData, "order_id"));
  const status = z.enum(["pending_confirmation", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"]).safeParse(formText(formData, "status"));
  if (!id.success || !status.success) return { ok: false as const, code: "invalid" as const };
  const result = await guard.access.supabase.rpc("transition_order_status", {
    p_order_id: id.data,
    p_new_status: status.data,
    p_reason: formText(formData, "reason") || null,
  });
  if (result.error) return { ok: false as const, code: "invalid_transition" as const };
  let termination = "not_needed";
  if (status.data === "cancelled") {
    const shipment = await guard.access.supabase.from("shipments")
      .select("external_delivery_id")
      .eq("order_id", id.data)
      .maybeSingle();
    if (shipment.error) termination = "lookup_failed";
    else if (shipment.data?.external_delivery_id) {
      try {
        const terminationResult = await terminateBostaDelivery(shipment.data.external_delivery_id);
        termination = terminationResult.demo ? "demo" : "terminated";
      } catch (error) {
        console.error("Bosta termination after order cancellation failed", error);
        termination = "failed";
      }
    }
  }
  revalidatePath(`/${guard.access.locale}/admin/orders`, "page");
  revalidatePath(`/${guard.access.locale}/admin/orders/[orderId]`, "page");
  revalidatePath(`/${guard.access.locale}/account/orders`, "page");
  return { ok: true as const, termination };
}

export async function sendOrderToBostaAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner", "fulfillment_operator"]);
  if (!guard.ok) return guard;
  const id = uuidSchema.safeParse(formText(formData, "order_id"));
  const packageType = z.enum(["SMALL", "MEDIUM", "LARGE", "Light Bulky", "Heavy Bulky"])
    .safeParse(formText(formData, "package_type"));
  if (!id.success || !packageType.success) return { ok: false as const, code: "invalid" as const };
  const orderResult = await guard.access.supabase.from("orders")
    .select("id, order_number, customer_name, customer_phone, shipping_address, total_piasters, payment_method, status")
    .eq("id", id.data).maybeSingle();
  if (orderResult.error || !orderResult.data) return { ok: false as const, code: "unavailable" as const };
  if (!["confirmed", "processing"].includes(orderResult.data.status)) {
    return { ok: false as const, code: "invalid_transition" as const };
  }
  const existingShipment = await guard.access.supabase.from("shipments")
    .select("external_delivery_id")
    .eq("order_id", id.data)
    .maybeSingle();
  if (existingShipment.error) return { ok: false as const, code: "unavailable" as const };
  if (existingShipment.data?.external_delivery_id) {
    return { ok: false as const, code: "shipment_exists" as const };
  }
  const addressParsed = z.object({
    governorate_code: z.string().min(1).max(80),
    city: z.string().min(1).max(160),
    area: z.string().min(1).max(160),
    address_line_1: z.string().min(1).max(300),
    building: z.string().max(100).optional(),
    floor: z.string().max(40).optional(),
    apartment: z.string().max(40).optional(),
    delivery_notes: z.string().max(500).optional(),
  }).safeParse(orderResult.data.shipping_address);
  if (!addressParsed.success) return { ok: false as const, code: "invalid_address" as const };
  const address = addressParsed.data;
  const mappings = await guard.access.supabase.from("shipping_area_mappings")
    .select("city_id, city_name, zone_id, zone_name, district_id, district_name")
    .eq("governorate_code", address.governorate_code)
    .eq("city_name", address.city)
    .eq("is_active", true);
  if (mappings.error) return { ok: false as const, code: "unavailable" as const };
  const mapping = (mappings.data ?? []).find((row) =>
    row.zone_name === address.area || row.district_name === address.area,
  );
  if (!mapping?.city_id || !mapping.city_name || !mapping.zone_id || !mapping.zone_name) {
    return { ok: false as const, code: "area_not_mapped" as const };
  }
  const line = [address.address_line_1, address.building].filter(Boolean).join(", ");
  const images = formText(formData, "delivery_images")
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  const allowToOpenPackage = formText(formData, "allow_to_open_package") === "true";
  const items = await guard.access.supabase.from("order_items")
    .select("quantity")
    .eq("order_id", id.data);
  if (items.error) return { ok: false as const, code: "unavailable" as const };
  const itemsCount = (items.data ?? []).reduce((total, row) => total + row.quantity, 0);
  if (itemsCount < 1) return { ok: false as const, code: "invalid" as const };
  const totalPiasters = parseBigintText(String(orderResult.data.total_piasters));
  if (totalPiasters === null) return { ok: false as const, code: "invalid" as const };
  const codPiasters = orderResult.data.payment_method === "cod" ? totalPiasters : BigInt(0);
  let delivery: Awaited<ReturnType<typeof createBostaDelivery>>;
  try {
    delivery = await createBostaDelivery({
      orderNumber: orderResult.data.order_number,
      receiverName: orderResult.data.customer_name,
      receiverPhone: orderResult.data.customer_phone,
      cityId: mapping.city_id,
      cityName: mapping.city_name,
      zoneId: mapping.zone_id,
      zoneName: mapping.zone_name,
      districtId: mapping.district_id ?? undefined,
      districtName: mapping.district_name ?? undefined,
      address: line,
      secondLine: address.area,
      buildingNumber: address.building,
      floor: address.floor,
      apartment: address.apartment,
      deliveryNotes: address.delivery_notes,
      packageType: packageType.data as BostaPackageType,
      packageDescription: `${itemsCount} LOTUS item(s)`,
      itemsCount,
      codPiasters,
      allowToOpenPackage,
      deliveryImages: images,
    });
  } catch (error) {
    console.error("Bosta delivery creation failed", error);
    const message = error instanceof Error && error.message.includes("30,000")
      ? "cod_limit"
      : error instanceof Error && error.message.includes("image")
        ? "delivery_images"
        : "bosta_unavailable";
    return { ok: false as const, code: message };
  }
  if (delivery.demo) {
    return { ok: true as const, demo: true };
  }
  const shipment = await guard.access.supabase.from("shipments").upsert({
    order_id: id.data,
    carrier_code: "bosta",
    provider: "bosta",
    external_delivery_id: delivery.deliveryId,
    tracking_number: delivery.trackingNumber,
    business_reference: orderResult.data.order_number,
    package_type: packageType.data,
    allow_to_open_package: allowToOpenPackage,
    cod_piasters: codPiasters.toString(),
    status: "ready",
    updated_by: guard.access.userId,
  }, { onConflict: "order_id" });
  if (shipment.error) {
    console.error("Bosta delivery was created but shipment could not be saved", shipment.error);
    return { ok: false as const, code: "delivery_created_save_failed" as const };
  }
  revalidatePath(`/${guard.access.locale}/admin/orders`, "page");
  revalidatePath(`/${guard.access.locale}/admin/orders/[orderId]`, "page");
  revalidatePath(`/${guard.access.locale}/account/orders/[orderNumber]`, "page");
  return { ok: true as const, demo: delivery.demo };
}

export async function syncOrderBostaAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner", "fulfillment_operator"]);
  if (!guard.ok) return guard;
  const orderId = uuidSchema.safeParse(formText(formData, "order_id"));
  if (!orderId.success) return { ok: false as const, code: "invalid" as const };
  const shipment = await guard.access.supabase.from("shipments")
    .select("external_delivery_id, tracking_number, business_reference")
    .eq("order_id", orderId.data)
    .maybeSingle();
  if (shipment.error || !shipment.data?.tracking_number) {
    return { ok: false as const, code: "missing_tracking" as const };
  }
  try {
    const tracking = await fetchBostaTracking(shipment.data.tracking_number);
    if (!tracking) return { ok: false as const, code: "demo_unavailable" as const };
    const result = await processBostaEvent(guard.access.supabase, {
      deliveryId: tracking.deliveryId || shipment.data.external_delivery_id,
      trackingNumber: tracking.trackingNumber,
      businessReference: tracking.businessReference || shipment.data.business_reference,
      state: tracking.state,
      type: tracking.type ?? null,
      timestamp: tracking.timeStamp,
      codEgp: tracking.cod,
      exceptionCode: tracking.exceptionCode,
    });
    if (!result.ok) return result;
  } catch (error) {
    console.error("Bosta tracking synchronization failed", error);
    return { ok: false as const, code: "bosta_unavailable" as const };
  }
  revalidatePath(`/${guard.access.locale}/admin/orders`, "page");
  revalidatePath(`/${guard.access.locale}/admin/orders/[orderId]`, "page");
  revalidatePath(`/${guard.access.locale}/account/orders/[orderNumber]`, "page");
  return { ok: true as const };
}

export async function terminateOrderShipmentAction(formData: FormData) {
  const guard = await getAccess(formText(formData, "locale"), ["owner", "fulfillment_operator"]);
  if (!guard.ok) return guard;
  const orderId = uuidSchema.safeParse(formText(formData, "order_id"));
  if (!orderId.success) return { ok: false as const, code: "invalid" as const };
  const shipment = await guard.access.supabase.from("shipments")
    .select("external_delivery_id, status")
    .eq("order_id", orderId.data)
    .maybeSingle();
  if (shipment.error || !shipment.data?.external_delivery_id) {
    return { ok: false as const, code: "missing_tracking" as const };
  }
  if (["delivered", "returned", "cancelled"].includes(shipment.data.status)) {
    return { ok: false as const, code: "invalid_transition" as const };
  }
  let termination: Awaited<ReturnType<typeof terminateBostaDelivery>>;
  try {
    termination = await terminateBostaDelivery(shipment.data.external_delivery_id);
  } catch (error) {
    console.error("Bosta shipment termination failed", error);
    return { ok: false as const, code: "bosta_unavailable" as const };
  }
  revalidateOperations(guard.access.locale, "orders");
  revalidatePath(`/${guard.access.locale}/account/orders/[orderNumber]`, "page");
  return { ok: true as const, demo: termination.demo };
}
