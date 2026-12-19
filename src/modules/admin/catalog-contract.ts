import { z } from "zod";
import { mediaAssetSchema } from "@/modules/admin/media-contract";

export const publicationStatusSchema = z.enum([
  "draft",
  "published",
  "archived",
]);

export const adminCategorySchema = z.object({
  id: z.string().uuid(),
  parent_category_id: z.string().uuid().nullable(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name_ar: z.string().min(1).max(160),
  name_en: z.string().min(1).max(160),
  description_ar: z.string().nullable(),
  description_en: z.string().nullable(),
  image_asset_id: z.string().uuid().nullable(),
  status: publicationStatusSchema,
  sort_order: z.number().int().safe(),
});

export const adminCollectionSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name_ar: z.string().min(1).max(240),
  name_en: z.string().min(1).max(240),
  description_ar: z.string().nullable(),
  description_en: z.string().nullable(),
  image_asset_id: z.string().uuid().nullable(),
  status: publicationStatusSchema,
  sort_order: z.number().int().safe(),
});

export const adminCategoryFormSchema = z.object({
  locale: z.enum(["ar", "en"]),
  id: z.string().uuid().optional(),
  parentCategoryId: z.string().uuid().nullable(),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160),
  nameAr: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  descriptionAr: z.string().trim().max(5000),
  descriptionEn: z.string().trim().max(5000),
  imageAssetId: z.string().uuid().nullable(),
  status: publicationStatusSchema,
  sortOrder: z.number().int().safe().min(-2147483648).max(2147483647),
});

export const adminCollectionFormSchema = z.object({
  locale: z.enum(["ar", "en"]),
  id: z.string().uuid().optional(),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160),
  nameAr: z.string().trim().min(1).max(240),
  nameEn: z.string().trim().min(1).max(240),
  descriptionAr: z.string().trim().max(5000),
  descriptionEn: z.string().trim().max(5000),
  imageAssetId: z.string().uuid().nullable(),
  status: publicationStatusSchema,
  sortOrder: z.number().int().safe().min(-2147483648).max(2147483647),
});

export const adminReferenceAssetSchema = mediaAssetSchema;

export type AdminCategory = z.infer<typeof adminCategorySchema>;
export type AdminCollection = z.infer<typeof adminCollectionSchema>;
