import { z } from "zod";

export const operationLocaleSchema = z.enum(["ar", "en"]);
export const operationsPageSchema = z.object({
  page: z.number().int().min(0).max(1000).default(0),
  query: z.string().trim().max(120).default(""),
});
export const piastersTextSchema = z.string().regex(/^\d+$/);

export const discountRowSchema = z.object({
  id: z.string().uuid(),
  code: z.string().regex(/^[A-Z0-9_-]{2,64}$/),
  discount_type: z.enum(["fixed_piasters", "percentage_basis_points"]),
  value: piastersTextSchema,
  max_discount_piasters: piastersTextSchema.nullable(),
  minimum_subtotal_piasters: piastersTextSchema,
  usage_limit: piastersTextSchema.nullable(),
  usage_count: piastersTextSchema,
  starts_at: z.string().nullable(),
  ends_at: z.string().nullable(),
  is_active: z.boolean(),
});

export const expenseRowSchema = z.object({
  id: z.string().uuid(),
  description: z.string(),
  amount_piasters: piastersTextSchema,
  category: z.string(),
  incurred_on: z.string(),
  notes: z.string().nullable(),
});

export const waitlistRowSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  locale: z.enum(["ar", "en"]),
  consented_at: z.string(),
  created_at: z.string(),
});

export const auditRowSchema = z.object({
  id: z.string().uuid(),
  action: z.string(),
  target_type: z.string(),
  created_at: z.string(),
});

export const shippingZoneRowSchema = z.object({
  id: z.string().uuid(),
  governorate_code: z.string().regex(/^[a-z0-9_-]{1,80}$/),
  name_ar: z.string().min(1).max(160),
  name_en: z.string().min(1).max(160),
  fee_piasters: piastersTextSchema,
  is_active: z.boolean(),
});

export const shippingAreaMappingSchema = z.object({
  id: z.string().uuid(),
  governorate_code: z.string(),
  city_id: z.string().nullable(),
  city_name: z.string().nullable(),
  zone_id: z.string().nullable(),
  zone_name: z.string().nullable(),
  district_id: z.string().nullable(),
  district_name: z.string().nullable(),
  is_active: z.boolean(),
});

export const userRoleRowSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(["owner", "catalog_manager", "fulfillment_operator", "support"]),
});
