import { z } from "zod";

const optionalText = z.string().trim().min(1).max(4000).nullable().optional();

const measurementSchema = z
  .object({
    label_ar: z.string().trim().min(1).max(120),
    label_en: z.string().trim().min(1).max(120),
    value_cm: z.number().positive(),
  })
  .strict();

const measurementGroupSchema = z
  .object({
    size: z.string().trim().min(1).max(80),
    measurements: z.array(measurementSchema).max(40),
  })
  .strict();

const notesTierSchema = z
  .object({
    ar: z.array(z.string().trim().min(1).max(120)).max(30),
    en: z.array(z.string().trim().min(1).max(120)).max(30),
  })
  .strict();

const notesSchema = z
  .object({
    top: notesTierSchema.nullable().optional(),
    middle: notesTierSchema.nullable().optional(),
    base: notesTierSchema.nullable().optional(),
  })
  .strict();

const customAttributeSchema = z
  .object({
    label_ar: z.string().trim().min(1).max(160),
    label_en: z.string().trim().min(1).max(160),
    value_ar: z.string().trim().min(1).max(1000),
    value_en: z.string().trim().min(1).max(1000),
  })
  .strict();

const sharedFields = {
  custom_attributes: z.array(customAttributeSchema).max(50).nullable().optional(),
};

const fashionFields = {
  fabric_ar: optionalText,
  fabric_en: optionalText,
  care_ar: optionalText,
  care_en: optionalText,
  fit_note_ar: optionalText,
  fit_note_en: optionalText,
  origin_country_ar: optionalText,
  origin_country_en: optionalText,
  model_info_ar: optionalText,
  model_info_en: optionalText,
  measurements_cm: z
    .array(measurementGroupSchema)
    .max(100)
    .nullable()
    .optional(),
  ...sharedFields,
};

const fragranceFields = {
  concentration_ar: optionalText,
  concentration_en: optionalText,
  notes: notesSchema.nullable().optional(),
  usage_ar: optionalText,
  usage_en: optionalText,
  ingredients_ar: optionalText,
  ingredients_en: optionalText,
  warnings_ar: optionalText,
  warnings_en: optionalText,
  origin_country_ar: optionalText,
  origin_country_en: optionalText,
  shelf_life_ar: optionalText,
  shelf_life_en: optionalText,
  manufacturer_label_ar: optionalText,
  manufacturer_label_en: optionalText,
  ...sharedFields,
};

export const fashionProductDetailsSchema = z
  .object({ kind: z.literal("fashion"), ...fashionFields })
  .strict();

export const fragranceProductDetailsSchema = z
  .object({ kind: z.literal("fragrance"), ...fragranceFields })
  .strict();

export const productDetailsSchema = z.discriminatedUnion("kind", [
  fashionProductDetailsSchema,
  fragranceProductDetailsSchema,
]);

export type ProductDetails = z.infer<typeof productDetailsSchema>;
export type FashionProductDetails = z.infer<
  typeof fashionProductDetailsSchema
>;
export type FragranceProductDetails = z.infer<
  typeof fragranceProductDetailsSchema
>;

const productDetailsObjectSchema = z.record(z.string(), z.unknown());

function logInvalidField(
  productId: string,
  field: string,
  error: z.ZodError,
) {
  console.error(
    `Ignoring invalid product detail field "${field}" for product ${productId}`,
    error,
  );
}

function parseOptionalFields(
  productId: string,
  raw: Record<string, unknown>,
  schemas: Record<string, z.ZodType>,
) {
  const parsedFields: Record<string, unknown> = {};

  for (const [field, schema] of Object.entries(schemas)) {
    const value = raw[field];
    if (value === undefined || value === null) {
      continue;
    }

    const parsed = schema.safeParse(value);
    if (parsed.success) {
      parsedFields[field] = parsed.data;
    } else {
      logInvalidField(productId, field, parsed.error);
    }
  }

  return parsedFields;
}

export function parseProductDetails(
  productId: string,
  department: "fashion" | "fragrance",
  value: unknown,
): ProductDetails | null {
  const rawResult = productDetailsObjectSchema.safeParse(value);
  if (!rawResult.success) {
    console.error(
      `Ignoring malformed product details for product ${productId}`,
      rawResult.error,
    );
    return null;
  }

  const raw = rawResult.data;
  if (raw.kind !== department) {
    console.error(
      `Ignoring product details with a mismatched kind for product ${productId}`,
    );
    return null;
  }

  const fieldSchemas =
    department === "fashion" ? fashionFields : fragranceFields;
  const normalized = {
    kind: department,
    ...parseOptionalFields(productId, raw, fieldSchemas),
  };
  const parsed = productDetailsSchema.safeParse(normalized);

  if (!parsed.success) {
    console.error(
      `Ignoring malformed product details for product ${productId}`,
      parsed.error,
    );
    return null;
  }

  return parsed.data;
}

export function validateProductDetailsForSave(
  department: "fashion" | "fragrance",
  value: unknown,
): ProductDetails {
  const details = productDetailsSchema.parse(value);
  if (details.kind !== department) {
    throw new Error("Product detail kind must match its department");
  }

  return details;
}
