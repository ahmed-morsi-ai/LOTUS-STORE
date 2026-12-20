import { z } from "zod";
import { safeCmsHrefSchema } from "@/lib/validation/urls";

export const cmsPublicationStatusSchema = z.enum([
  "draft",
  "published",
  "archived",
]);

export const cmsHomepageSectionSchema = z.object({
  id: z.string().uuid(),
  section_type: z.enum([
    "hero",
    "editorial",
    "category_feature",
    "product_rail",
    "story",
    "trust",
    "custom",
  ]),
  title_ar: z.string().nullable(),
  title_en: z.string().nullable(),
  status: cmsPublicationStatusSchema,
  sort_order: z.number().int(),
  starts_at: z.string().nullable(),
  ends_at: z.string().nullable(),
});

export const cmsBlockSchema = z.object({
  id: z.string().uuid(),
  block_type: z.enum(["heading", "text", "image", "cta", "product_grid", "spacer"]),
  content: z.record(z.string(), z.unknown()),
  media_asset_id: z.string().uuid().nullable(),
  collection_id: z.string().uuid().nullable(),
  product_id: z.string().uuid().nullable(),
  sort_order: z.number().int(),
});

export const cmsContentPageSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title_ar: z.string(),
  title_en: z.string(),
  seo_title_ar: z.string().nullable(),
  seo_title_en: z.string().nullable(),
  seo_description_ar: z.string().nullable(),
  seo_description_en: z.string().nullable(),
  status: cmsPublicationStatusSchema,
  requires_legal_review: z.boolean(),
});

export const cmsFaqSchema = z.object({
  id: z.string().uuid(),
  question_ar: z.string(),
  question_en: z.string(),
  answer_ar: z.string(),
  answer_en: z.string(),
  status: cmsPublicationStatusSchema,
  sort_order: z.number().int(),
});

export const cmsTrustSchema = z.object({
  id: z.string().uuid(),
  title_ar: z.string(),
  title_en: z.string(),
  description_ar: z.string().nullable(),
  description_en: z.string().nullable(),
  icon_key: z.string().nullable(),
  status: cmsPublicationStatusSchema,
  sort_order: z.number().int(),
});

export const cmsMenuSchema = z.object({
  id: z.string().uuid(),
  menu_key: z.enum(["primary", "footer"]),
  status: cmsPublicationStatusSchema,
});

export const cmsNavigationItemSchema = z.object({
  id: z.string().uuid(),
  menu_id: z.string().uuid(),
  label_ar: z.string(),
  label_en: z.string(),
  href: safeCmsHrefSchema,
  status: cmsPublicationStatusSchema,
  sort_order: z.number().int(),
});

export const cmsSettingsSchema = z.object({
  id: z.number().int(),
  brand_name_ar: z.string().nullable(),
  brand_name_en: z.string().nullable(),
  tagline_ar: z.string().nullable(),
  tagline_en: z.string().nullable(),
  logo_asset_id: z.string().uuid().nullable(),
  contact_email: z.string().nullable(),
  contact_phone: z.string().nullable(),
  contact_address_ar: z.string().nullable(),
  contact_address_en: z.string().nullable(),
  whatsapp_number: z.string().nullable(),
  working_hours_ar: z.string().nullable(),
  working_hours_en: z.string().nullable(),
  cod_enabled: z.boolean(),
  fragrance_sales_enabled: z.boolean(),
  online_payments_enabled: z.boolean(),
  maintenance_mode: z.boolean(),
  show_prices: z.boolean(),
  legal_draft_notice_enabled: z.boolean(),
  currency: z.literal("EGP"),
  cod_fee_piasters: z.number().int().nonnegative(),
  free_shipping_threshold_piasters: z.number().int().nonnegative().nullable(),
});
