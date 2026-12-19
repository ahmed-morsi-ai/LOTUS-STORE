import { z } from "zod";
import { fragranceProductDetailsSchema } from "@/modules/catalog/product-details";

const nullableText = z.string().trim().max(4000).nullable();

const productMeasurementSchema = z
  .object({
    label_ar: z.string().trim().min(1).max(120),
    label_en: z.string().trim().min(1).max(120),
    value_cm: z.number().positive(),
  })
  .strict();

const productMeasurementGroupSchema = z
  .object({
    size: z.string().trim().min(1).max(80),
    measurements: z.array(productMeasurementSchema).max(40),
  })
  .strict();

export const productAiVariantSchema = z
  .object({
    sku_suggestion: z.string().trim().max(100).nullable(),
    color_ar: nullableText,
    color_en: nullableText,
    size: z.string().trim().max(80).nullable(),
    price_egp_string: z.string().trim().max(40).nullable(),
    compare_at_egp_string: z.string().trim().max(40).nullable(),
    stock_qty: z.number().int().safe().nonnegative().nullable(),
    unit_cost_egp_string: z.string().trim().max(40).nullable(),
  })
  .strict();

export const productAiDraftSchema = z
  .object({
    product_type: z.enum(["fashion", "fragrance"]),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(160),
    title_ar: z.string().trim().min(1).max(240),
    title_en: z.string().trim().min(1).max(240),
    description_ar: z.string().trim().max(10000),
    description_en: z.string().trim().max(10000),
    fabric_details_ar: nullableText,
    fabric_details_en: nullableText,
    care_instructions_ar: nullableText,
    care_instructions_en: nullableText,
    fit_note_ar: nullableText,
    fit_note_en: nullableText,
    origin_ar: nullableText,
    origin_en: nullableText,
    model_info_ar: nullableText,
    model_info_en: nullableText,
    measurements_cm: z
      .array(productMeasurementGroupSchema)
      .max(100)
      .nullable(),
    suggested_category_ids: z
      .array(z.string().uuid())
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length),
    suggested_collection_ids: z
      .array(z.string().uuid())
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length),
    variants: z.array(productAiVariantSchema).max(100),
    image_alt_ar: z.string().trim().min(1).max(500),
    image_alt_en: z.string().trim().min(1).max(500),
    missing_info_warnings: z.array(z.string().trim().min(1).max(500)).max(20),
  })
  .strict();

export const productAiGenerateInputSchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    prompt: z.string().trim().min(2).max(4000),
    mediaAssetIds: z.array(z.string().uuid()).min(1).max(4),
  })
  .strict()
  .refine(
    ({ mediaAssetIds }) =>
      new Set(mediaAssetIds).size === mediaAssetIds.length,
    { path: ["mediaAssetIds"] },
  );

export const productAiTaxonomyOptionSchema = z
  .object({
    id: z.string().uuid(),
    name_ar: z.string().min(1).max(240),
    name_en: z.string().min(1).max(240),
  })
  .strict();

const productAiVariantSaveSchema = productAiVariantSchema.extend({
  volume_ml: z.string().trim().max(16).nullable(),
});

export const productAiSaveDraftSchema = productAiDraftSchema.extend({
  variants: z.array(productAiVariantSaveSchema).max(100),
});

export const productAiFragranceDetailsSchema = fragranceProductDetailsSchema
  .omit({ kind: true, custom_attributes: true })
  .partial()
  .strict();

export const productAiSaveInputSchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    draft: productAiSaveDraftSchema,
    fragranceDetails: productAiFragranceDetailsSchema,
    mediaAssetIds: z.array(z.string().uuid()).min(1).max(4),
    categoryIds: z.array(z.string().uuid()).max(100),
    collectionIds: z.array(z.string().uuid()).max(100),
    measurementsJson: z.string().max(40000).nullable(),
    updatePrimaryImageAlt: z.boolean(),
    publish: z.boolean(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      new Set(value.mediaAssetIds).size !== value.mediaAssetIds.length ||
      new Set(value.categoryIds).size !== value.categoryIds.length ||
      new Set(value.collectionIds).size !== value.collectionIds.length
    ) {
      context.addIssue({ code: "custom", message: "Duplicate selected ID" });
    }
    if (
      value.draft.variants.some(
        (variant) =>
          !variant.price_egp_string?.trim() &&
          (variant.stock_qty !== null ||
            Boolean(variant.unit_cost_egp_string?.trim())),
      )
    ) {
      context.addIssue({
        code: "custom",
        message: "Stock and costs require a priced variant",
      });
    }
  });

type JsonSchema = Readonly<{
  type?: string | readonly string[];
  enum?: readonly string[];
  properties?: Readonly<Record<string, JsonSchema>>;
  required?: readonly string[];
  items?: JsonSchema;
  additionalProperties?: boolean;
}>;

const nullableStringSchema = {
  type: ["string", "null"],
} as const satisfies JsonSchema;

const objectSchema = (
  properties: Readonly<Record<string, JsonSchema>>,
  required: readonly string[],
): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const measurementSchema = objectSchema(
  {
    label_ar: { type: "string" },
    label_en: { type: "string" },
    value_cm: { type: "number" },
  },
  ["label_ar", "label_en", "value_cm"],
);

const measurementGroupSchema = objectSchema(
  {
    size: { type: "string" },
    measurements: { type: "array", items: measurementSchema },
  },
  ["size", "measurements"],
);

const aiVariantSchema = objectSchema(
  {
    sku_suggestion: nullableStringSchema,
    color_ar: nullableStringSchema,
    color_en: nullableStringSchema,
    size: nullableStringSchema,
    price_egp_string: nullableStringSchema,
    compare_at_egp_string: nullableStringSchema,
    stock_qty: { type: ["integer", "null"] },
    unit_cost_egp_string: nullableStringSchema,
  },
  [
    "sku_suggestion",
    "color_ar",
    "color_en",
    "size",
    "price_egp_string",
    "compare_at_egp_string",
    "stock_qty",
    "unit_cost_egp_string",
  ],
);

const productAiPropertySchema = {
  product_type: { type: "string", enum: ["fashion", "fragrance"] },
  slug: { type: "string" },
  title_ar: { type: "string" },
  title_en: { type: "string" },
  description_ar: { type: "string" },
  description_en: { type: "string" },
  fabric_details_ar: nullableStringSchema,
  fabric_details_en: nullableStringSchema,
  care_instructions_ar: nullableStringSchema,
  care_instructions_en: nullableStringSchema,
  fit_note_ar: nullableStringSchema,
  fit_note_en: nullableStringSchema,
  origin_ar: nullableStringSchema,
  origin_en: nullableStringSchema,
  model_info_ar: nullableStringSchema,
  model_info_en: nullableStringSchema,
  measurements_cm: {
    type: ["array", "null"],
    items: measurementGroupSchema,
  },
  suggested_category_ids: {
    type: "array",
    items: { type: "string" },
  },
  suggested_collection_ids: {
    type: "array",
    items: { type: "string" },
  },
  variants: { type: "array", items: aiVariantSchema },
  image_alt_ar: { type: "string" },
  image_alt_en: { type: "string" },
  missing_info_warnings: { type: "array", items: { type: "string" } },
} satisfies Readonly<Record<string, JsonSchema>>;

export const productAiJsonSchema = objectSchema(
  productAiPropertySchema,
  Object.keys(productAiPropertySchema),
);

export function toGeminiResponseSchema(schema: JsonSchema): Record<string, unknown> {
  const rawTypes = Array.isArray(schema.type)
    ? schema.type
    : schema.type
      ? [schema.type]
      : [];
  const nonNullType = rawTypes.find((type) => type !== "null");
  if (!nonNullType) {
    throw new Error("Unsupported structured output schema");
  }

  const converted: Record<string, unknown> = {
    type: nonNullType.toUpperCase(),
  };
  if (rawTypes.includes("null")) {
    converted.nullable = true;
  }
  if (schema.enum) {
    converted.enum = schema.enum;
  }
  if (schema.required) {
    converted.required = schema.required;
  }
  if (schema.properties) {
    converted.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([key, value]) => [
        key,
        toGeminiResponseSchema(value),
      ]),
    );
  }
  if (schema.items) {
    converted.items = toGeminiResponseSchema(schema.items);
  }
  return converted;
}

export type ProductAiDraft = z.infer<typeof productAiDraftSchema>;
export type ProductAiVariant = z.infer<typeof productAiVariantSchema>;
export type ProductAiSaveInput = z.infer<typeof productAiSaveInputSchema>;
export type ProductAiTaxonomyOption = z.infer<
  typeof productAiTaxonomyOptionSchema
>;
