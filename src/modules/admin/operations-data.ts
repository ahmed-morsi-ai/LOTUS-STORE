import "server-only";

import type { AdminSupabaseClient } from "@/lib/auth/admin";
import {
  auditRowSchema,
  discountRowSchema,
  expenseRowSchema,
  shippingAreaMappingSchema,
  shippingZoneRowSchema,
  userRoleRowSchema,
  waitlistRowSchema,
} from "@/modules/admin/operations-contract";

export const OPERATIONS_PAGE_SIZE = 50;

function escapedLike(value: string) {
  return value.replace(/[%_\\]/g, "\\$&");
}

export async function loadDiscounts(supabase: AdminSupabaseClient) {
  const { data, error } = await supabase
    .from("discount_codes")
    .select("id, code, discount_type, value, max_discount_piasters, minimum_subtotal_piasters, usage_limit, usage_count, starts_at, ends_at, is_active")
    .order("created_at", { ascending: false });
  if (error) return { status: "error" as const };
  const parsed = discountRowSchema.array().safeParse(data);
  return parsed.success
    ? { status: "ready" as const, items: parsed.data }
    : { status: "error" as const };
}

export async function loadExpenses(supabase: AdminSupabaseClient, page: number) {
  const items = [];
  let total = BigInt(0);
  let count = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("business_expenses")
      .select("id, description, amount_piasters, category, incurred_on, notes")
      .order("incurred_on", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) return { status: "error" as const };
    const parsed = expenseRowSchema.array().safeParse(data);
    if (!parsed.success) return { status: "error" as const };
    for (const [index, row] of parsed.data.entries()) {
      total += BigInt(row.amount_piasters);
      const rowIndex = from + index;
      if (rowIndex >= page * OPERATIONS_PAGE_SIZE && rowIndex < (page + 1) * OPERATIONS_PAGE_SIZE) {
        items.push(row);
      }
    }
    count += parsed.data.length;
    if (parsed.data.length < 1000) break;
    if (from >= 10000) return { status: "error" as const };
  }
  return {
    status: "ready" as const,
    items,
    totalPiasters: total.toString(),
    count,
    hasMore: count > (page + 1) * OPERATIONS_PAGE_SIZE,
  };
}

export async function loadWaitlist(
  supabase: AdminSupabaseClient,
  { query, locale, page }: { query: string; locale: string; page: number },
) {
  let request = supabase
    .from("waitlist_subscribers")
    .select("id, email, locale, consented_at, created_at", { count: "exact" })
    .order("created_at", { ascending: false });
  request = request.order("id", { ascending: true });
  if (query) request = request.ilike("email", `%${escapedLike(query)}%`);
  if (locale === "ar" || locale === "en") request = request.eq("locale", locale);
  const { data, error, count } = await request.range(
    page * OPERATIONS_PAGE_SIZE,
    page * OPERATIONS_PAGE_SIZE + OPERATIONS_PAGE_SIZE - 1,
  );
  if (error) return { status: "error" as const };
  const parsed = waitlistRowSchema.array().safeParse(data);
  return parsed.success
    ? { status: "ready" as const, items: parsed.data, count: count ?? 0, hasMore: (count ?? 0) > (page + 1) * OPERATIONS_PAGE_SIZE }
    : { status: "error" as const };
}

export async function loadAuditLogs(
  supabase: AdminSupabaseClient,
  { action, targetType, page }: { action: string; targetType: string; page: number },
) {
  let request = supabase
    .from("audit_logs")
    .select("id, action, target_type, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true });
  if (action) request = request.ilike("action", `%${escapedLike(action)}%`);
  if (targetType) request = request.eq("target_type", targetType);
  const { data, error, count } = await request.range(
    page * OPERATIONS_PAGE_SIZE,
    page * OPERATIONS_PAGE_SIZE + OPERATIONS_PAGE_SIZE - 1,
  );
  if (error) return { status: "error" as const };
  const parsed = auditRowSchema.array().safeParse(data);
  return parsed.success
    ? { status: "ready" as const, items: parsed.data, count: count ?? 0, hasMore: (count ?? 0) > (page + 1) * OPERATIONS_PAGE_SIZE }
    : { status: "error" as const };
}

export async function loadTeamRoles(supabase: AdminSupabaseClient) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("user_id, role")
    .order("user_id");
  if (error) return { status: "error" as const };
  const parsed = userRoleRowSchema.array().safeParse(data);
  return parsed.success
    ? { status: "ready" as const, items: parsed.data, ownerCount: parsed.data.filter((row) => row.role === "owner").length }
    : { status: "error" as const };
}

export async function loadShipping(supabase: AdminSupabaseClient) {
  const [zones, mappings] = await Promise.all([
    supabase.from("shipping_zones")
      .select("id, governorate_code, name_ar, name_en, fee_piasters, is_active")
      .order("governorate_code"),
    supabase.from("shipping_area_mappings")
      .select("id, governorate_code, city_id, city_name, zone_id, zone_name, district_id, district_name, is_active")
      .order("governorate_code")
      .order("city_name"),
  ]);
  if (zones.error || mappings.error) return { status: "error" as const };
  const parsedZones = shippingZoneRowSchema.array().safeParse(zones.data);
  const parsedMappings = shippingAreaMappingSchema.array().safeParse(mappings.data);
  return parsedZones.success && parsedMappings.success
    ? { status: "ready" as const, zones: parsedZones.data, mappings: parsedMappings.data }
    : { status: "error" as const };
}
