import "server-only";

import { z } from "zod";
import { requireAdminRole, type AdminLocale } from "@/lib/auth/admin";
import { formatPiastersAsEgp, MAX_POSTGRES_BIGINT, parseEgpToPiasters } from "@/modules/admin/money";
import { revalidateAdminProducts } from "@/modules/admin/revalidation";

const costRowSchema = z.object({
  variant_id: z.string().uuid(),
  unit_cost_piasters: z.union([
    z.string().regex(/^\d+$/),
    z.number().int().safe().nonnegative().transform(String),
  ]),
});

export type OwnerVariantCost = Readonly<{
  variantId: string;
  unitCostEgp: string;
}>;

export type OwnerCostLoadResult =
  | Readonly<{ status: "ready"; costs: OwnerVariantCost[] }>
  | Readonly<{ status: "error" }>;

export type OwnerCostSaveResult =
  | Readonly<{ ok: true }>
  | Readonly<{
      ok: false;
      code: "invalid" | "invalid_money" | "unavailable" | "missing";
    }>;

function isPostgresBigint(value: string) {
  try {
    const parsed = BigInt(value);
    return parsed >= BigInt(0) && parsed <= MAX_POSTGRES_BIGINT;
  } catch {
    return false;
  }
}

export async function loadOwnerVariantCosts(
  locale: AdminLocale,
  variantIds: readonly string[],
): Promise<OwnerCostLoadResult> {
  const access = await requireAdminRole(["owner"], locale);
  if (access.status !== "authorized") {
    return { status: "error" };
  }

  const ids = z.array(z.string().uuid()).max(1000).safeParse([...new Set(variantIds)]);
  if (!ids.success) {
    console.error("Admin owner cost variant list validation failed", ids.error);
    return { status: "error" };
  }
  if (ids.data.length === 0) {
    return { status: "ready", costs: [] };
  }

  const { data, error } = await access.supabase
    .from("inventory_costs")
    .select("variant_id, unit_cost_piasters")
    .in("variant_id", ids.data);
  if (error) {
    console.error("Admin owner unit cost query failed", error);
    return { status: "error" };
  }

  const rows = costRowSchema.array().safeParse(data);
  if (!rows.success) {
    console.error("Admin owner unit cost response validation failed", rows.error);
    return { status: "error" };
  }
  const costs: OwnerVariantCost[] = [];
  for (const row of rows.data) {
    if (!isPostgresBigint(row.unit_cost_piasters)) {
      console.error("Admin owner unit cost exceeded supported integer bounds");
      return { status: "error" };
    }
    costs.push({
      variantId: row.variant_id,
      unitCostEgp: formatPiastersAsEgp(row.unit_cost_piasters),
    });
  }
  return { status: "ready", costs };
}

export async function saveOwnerVariantCost(
  localeValue: unknown,
  variantIdValue: unknown,
  egpValue: unknown,
): Promise<OwnerCostSaveResult> {
  const locale = z.enum(["ar", "en"]).safeParse(localeValue);
  const variantId = z.string().uuid().safeParse(variantIdValue);
  const egp = z.string().trim().min(1).max(40).safeParse(egpValue);
  if (!locale.success || !variantId.success || !egp.success) {
    return { ok: false, code: "invalid" };
  }
  const unitCostPiasters = parseEgpToPiasters(egp.data);
  if (unitCostPiasters === null) {
    return { ok: false, code: "invalid_money" };
  }

  const access = await requireAdminRole(["owner"], locale.data);
  if (access.status !== "authorized") {
    return { ok: false, code: "unavailable" };
  }

  const { data, error } = await access.supabase
    .from("inventory_costs")
    .upsert(
      {
        variant_id: variantId.data,
        unit_cost_piasters: unitCostPiasters.toString(),
        updated_by: access.userId,
      },
      { onConflict: "variant_id" },
    )
    .select("variant_id")
    .maybeSingle();
  if (error) {
    console.error("Admin owner unit cost save failed", error);
    return {
      ok: false,
      code: error.code === "23503" ? "missing" : "unavailable",
    };
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }

  revalidateAdminProducts(locale.data);
  return { ok: true };
}
