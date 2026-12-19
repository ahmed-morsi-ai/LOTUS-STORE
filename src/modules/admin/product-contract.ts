import { z } from "zod";
import {
  fashionProductDetailsSchema,
  fragranceProductDetailsSchema,
  productDetailsSchema,
} from "@/modules/catalog/product-details";
import { publicationStatusSchema } from "@/modules/admin/catalog-contract";
import { MAX_VARIANT_PRICE_PIASTERS } from "@/modules/admin/money";

export const productTypeSchema = z.enum(["fashion", "fragrance"]);
export const complianceStatusSchema = z.enum([
  "not_required",
  "pending",
  "approved",
  "rejected",
]);

const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(160);

export const adminProductSchema = z.object({
  id: z.string().uuid(),
  slug: slugSchema,
  product_type: productTypeSchema,
  name_ar: z.string().min(1).max(240),
  name_en: z.string().min(1).max(240),
  description_ar: z.string().nullable(),
  description_en: z.string().nullable(),
  product_details: z.unknown(),
  status: publicationStatusSchema,
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
});

export const productSalesControlsSchema = z.object({
  product_id: z.string().uuid(),
  is_purchasable: z.boolean(),
  compliance_status: complianceStatusSchema,
});

const pricePiastersSchema = z
  .number()
  .int()
  .safe()
  .min(0)
  .max(Number(MAX_VARIANT_PRICE_PIASTERS));

export const adminProductVariantSchema = z.object({
  id: z.string().uuid(),
  product_id: z.string().uuid(),
  sku: z.string().min(1).max(100),
  size_label: z.string().nullable(),
  volume_ml: z.number().nullable(),
  price_piasters: pricePiastersSchema,
  attributes: z.record(z.string(), z.unknown()),
  is_active: z.boolean(),
  is_available: z.boolean(),
});

export const adminInventoryItemSchema = z.object({
  variant_id: z.string().uuid(),
  on_hand: z.number().int().safe().nonnegative(),
  reserved: z.number().int().safe().nonnegative(),
});

export const productListQuerySchema = z.object({
  query: z.string().trim().max(80).regex(/^[\p{L}\p{N} ._-]*$/u).default(""),
  productType: productTypeSchema.nullable().default(null),
  status: publicationStatusSchema.nullable().default(null),
  categoryId: z.string().uuid().nullable().default(null),
  page: z.number().int().safe().min(0).max(10000).default(0),
});

export const productFormSchema = z.object({
  locale: z.enum(["ar", "en"]),
  id: z.string().uuid().optional(),
  productType: productTypeSchema,
  slug: slugSchema,
  nameAr: z.string().trim().min(1).max(240),
  nameEn: z.string().trim().min(1).max(240),
  descriptionAr: z.string().trim().max(10000),
  descriptionEn: z.string().trim().max(10000),
  status: publicationStatusSchema,
});

export const productRelationsSchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    productId: z.string().uuid(),
    categoryIds: z.array(z.string().uuid()).max(100),
    primaryCategoryId: z.string().uuid().nullable(),
    collectionIds: z.array(z.string().uuid()).max(100),
  })
  .superRefine((value, context) => {
    if (
      new Set(value.categoryIds).size !== value.categoryIds.length ||
      new Set(value.collectionIds).size !== value.collectionIds.length
    ) {
      context.addIssue({ code: "custom", message: "Duplicate relation ID" });
    }
    if (
      value.primaryCategoryId !== null &&
      !value.categoryIds.includes(value.primaryCategoryId)
    ) {
      context.addIssue({
        code: "custom",
        message: "Primary category must be assigned",
      });
    }
    if (value.categoryIds.length === 0 && value.primaryCategoryId !== null) {
      context.addIssue({
        code: "custom",
        message: "Primary category requires a category",
      });
    }
  });

export const productGallerySchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    productId: z.string().uuid(),
    items: z
      .array(
        z.object({
          mediaAssetId: z.string().uuid(),
          sortOrder: z.number().int().safe().min(0).max(10000),
          isPrimary: z.boolean(),
        }),
      )
      .max(100),
  })
  .superRefine((value, context) => {
    const ids = value.items.map((item) => item.mediaAssetId);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: "custom", message: "Duplicate media asset" });
    }
    if (
      value.items.length > 0 &&
      value.items.filter((item) => item.isPrimary).length !== 1
    ) {
      context.addIssue({
        code: "custom",
        message: "A non-empty gallery requires one primary image",
      });
    }
  });

export const variantFormSchema = z.object({
  locale: z.enum(["ar", "en"]),
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  sku: z.string().trim().min(1).max(100),
  sizeLabel: z.string().trim().max(80),
  volumeMl: z.string().trim(),
  priceEgp: z.string().trim().min(1).max(40),
  colorAr: z.string().trim().max(120),
  colorEn: z.string().trim().max(120),
  isActive: z.enum(["true", "false"]),
});

export const inventoryAdjustmentSchema = z.object({
  locale: z.enum(["ar", "en"]),
  variantId: z.string().uuid(),
  onHandDelta: z.string().max(11).regex(/^-?\d+$/),
  reason: z.string().trim().min(1).max(120),
  reference: z.string().trim().max(240),
});

export const fragranceComplianceSchema = z.object({
  locale: z.enum(["ar", "en"]),
  productId: z.string().uuid(),
  approved: z.enum(["true", "false"]),
  complianceReference: z.string().trim().max(240),
  confirmation: z.enum(["true", "false"]),
});

export const purchasabilitySchema = z.object({
  locale: z.enum(["ar", "en"]),
  productId: z.string().uuid(),
  isPurchasable: z.enum(["true", "false"]),
});

export const productTypeDetailsSchema = z.discriminatedUnion("kind", [
  fashionProductDetailsSchema,
  fragranceProductDetailsSchema,
]);

export type AdminProduct = z.infer<typeof adminProductSchema>;
export type AdminProductVariant = z.infer<typeof adminProductVariantSchema>;
export type AdminInventoryItem = z.infer<typeof adminInventoryItemSchema>;
export type ProductType = z.infer<typeof productTypeSchema>;
export type ProductDetails = z.infer<typeof productDetailsSchema>;
export type ComplianceStatus = z.infer<typeof complianceStatusSchema>;
