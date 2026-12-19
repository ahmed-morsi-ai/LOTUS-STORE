import "server-only";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";

const checkoutOptionsSchema = z.object({
  cod_enabled: z.boolean(),
  online_payments_enabled: z.boolean(),
  maintenance_mode: z.boolean(),
  cod_fee_piasters: z
    .union([
      z.number().int().safe().nonnegative(),
      z.string().regex(/^\d+$/),
    ])
    .transform(String),
  free_shipping_threshold_piasters: z
    .union([
      z.number().int().safe().nonnegative(),
      z.string().regex(/^\d+$/),
    ])
    .transform(String)
    .nullable(),
});

const shippingZoneSchema = z.object({
  governorate_code: z.string().min(1).max(80),
  name_ar: z.string().trim().min(1).max(160),
  name_en: z.string().trim().min(1).max(160),
});

export type CheckoutOptions = Readonly<{
  status: "ready" | "configuration" | "unavailable";
  codEnabled: boolean;
  onlinePaymentsEnabled: boolean;
  maintenanceMode: boolean;
  codFeePiasters: string;
  freeShippingThresholdPiasters: string | null;
  shippingZones: Array<{
    governorateCode: string;
    name: string;
  }>;
}>;

export async function getCheckoutOptions(
  locale: "ar" | "en",
): Promise<CheckoutOptions> {
  if (!isPublicSupabaseConfigured()) {
    return {
      status: "configuration",
      codEnabled: false,
      onlinePaymentsEnabled: false,
      maintenanceMode: true,
      codFeePiasters: "0",
      freeShippingThresholdPiasters: null,
      shippingZones: [],
    };
  }

  const supabase = await createClient();
  const [settingsResult, zonesResult] = await Promise.all([
    supabase
      .from("site_settings")
      .select(
        "cod_enabled, online_payments_enabled, maintenance_mode, cod_fee_piasters, free_shipping_threshold_piasters",
      )
      .eq("id", 1)
      .maybeSingle(),
    supabase
      .from("shipping_zones")
      .select("governorate_code, name_ar, name_en")
      .eq("is_active", true)
      .order("name_en", { ascending: true })
      .order("governorate_code", { ascending: true }),
  ]);

  if (settingsResult.error || zonesResult.error) {
    console.error("Unable to load checkout options", {
      settings: settingsResult.error,
      zones: zonesResult.error,
    });
    return {
      status: "unavailable",
      codEnabled: false,
      onlinePaymentsEnabled: false,
      maintenanceMode: true,
      codFeePiasters: "0",
      freeShippingThresholdPiasters: null,
      shippingZones: [],
    };
  }

  const settings = checkoutOptionsSchema.safeParse(settingsResult.data);
  const zones = z.array(shippingZoneSchema).safeParse(zonesResult.data ?? []);
  if (!settings.success || !zones.success) {
    console.error("Invalid checkout options response", {
      settings: settings.success ? null : settings.error,
      zones: zones.success ? null : zones.error,
    });
    return {
      status: "unavailable",
      codEnabled: false,
      onlinePaymentsEnabled: false,
      maintenanceMode: true,
      codFeePiasters: "0",
      freeShippingThresholdPiasters: null,
      shippingZones: [],
    };
  }

  return {
    status: "ready",
    codEnabled: settings.data.cod_enabled,
    onlinePaymentsEnabled: settings.data.online_payments_enabled,
    maintenanceMode: settings.data.maintenance_mode,
    codFeePiasters: settings.data.cod_fee_piasters,
    freeShippingThresholdPiasters:
      settings.data.free_shipping_threshold_piasters,
    shippingZones: zones.data.map((zone) => ({
      governorateCode: zone.governorate_code,
      name: locale === "ar" ? zone.name_ar : zone.name_en,
    })),
  };
}
