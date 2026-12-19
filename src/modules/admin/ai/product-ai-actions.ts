"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminRole } from "@/lib/auth/admin";
import type { AdminSupabaseClient } from "@/lib/auth/admin";
import { hasImageSignature } from "@/modules/admin/image-signature";
import { MEDIA_BUCKET } from "@/modules/admin/media-data";
import { mediaAltInputSchema } from "@/modules/admin/media-contract";
import { saveOwnerVariantCost } from "@/modules/admin/product-costs";
import {
  productFormSchema,
  productGallerySchema,
  productRelationsSchema,
  productTypeDetailsSchema,
  variantFormSchema,
} from "@/modules/admin/product-contract";
import {
  formatPiastersAsEgp,
  MAX_VARIANT_PRICE_PIASTERS,
  parseEgpToPiasters,
} from "@/modules/admin/money";
import { revalidateAdminProducts } from "@/modules/admin/revalidation";
import { generateProductAiContent, getProductAiProviderConfig } from "@/modules/admin/ai/product-ai-provider";
import {
  productAiDraftSchema,
  productAiGenerateInputSchema,
  productAiSaveInputSchema,
  productAiTaxonomyOptionSchema,
  type ProductAiDraft,
  type ProductAiSaveInput,
  type ProductAiTaxonomyOption,
} from "@/modules/admin/ai/product-ai-contract";

const catalogRoles = ["owner", "catalog_manager"] as const;
const allowedImageMimeSchema = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const maximumImageBytes = 10 * 1024 * 1024;
const maximumTotalImageBytes = 20 * 1024 * 1024;
const maximumInventoryQuantity = 2_147_483_647;

const selectedImageSchema = z
  .object({
    id: z.string().uuid(),
    storage_path: z.string().min(1).max(1024),
    mime_type: z.string(),
    file_size_bytes: z.number().int().safe().positive().max(maximumImageBytes),
  })
  .strict();
const aiImageRowSchema = selectedImageSchema.extend({
  mime_type: allowedImageMimeSchema,
});

const taxonomyRowSchema = productAiTaxonomyOptionSchema.extend({
  status: z.string(),
});

type CatalogErrorCode =
  | "invalid"
  | "not_configured"
  | "unavailable"
  | "duplicate"
  | "referenced"
  | "locked"
  | "invalid_money"
  | "invalid_media"
  | "invalid_response"
  | "missing_api_key"
  | "invalid_provider"
  | "owner_required";

function mapDatabaseError(error: { code?: string; message: string }) {
  console.error("AI Studio product mutation failed", {
    code: error.code,
  });
  if (error.code === "23505") {
    return "duplicate" as const;
  }
  if (error.code === "23503") {
    return "referenced" as const;
  }
  return "unavailable" as const;
}

function normalizeDigits(value: string) {
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
  return value
    .replace(/[٠-٩]/g, (digit) => String(arabicDigits.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(persianDigits.indexOf(digit)))
    .replace(/٬/g, "")
    .replace(/٫/g, ".");
}

function hasRecentNegation(value: string, index: number) {
  const preceding = value.slice(Math.max(0, index - 48), index);
  return /(?:\b(?:no|not|without|never|isn't|aren't|don't|doesn't)\b|لا|ليس|ليست|غير|بدون|مش|مافيش)[^.!?؟,،;؛\n]{0,32}$/iu.test(
    preceding,
  );
}

function findLabeledNumbers(prompt: string, expression: RegExp) {
  const normalized = normalizeDigits(prompt);
  const matches = new Set<string>();
  for (const match of normalized.matchAll(expression)) {
    if (match[1] && !hasRecentNegation(normalized, match.index ?? 0)) {
      matches.add(match[1].replace(/,/g, ""));
    }
  }
  return matches;
}

function findExplicitMeasurementValues(prompt: string) {
  const normalized = normalizeDigits(prompt);
  const counts = new Map<string, number>();
  const expression =
    /(?:^|[^\p{L}\p{N}.])(-?\d+(?:\.\d+)?)\s*(?:cm|centimeters?|سم|سنتيمتر)(?=[^\p{L}\p{N}]|$)/giu;
  for (const match of normalized.matchAll(expression)) {
    if (hasRecentNegation(normalized, match.index ?? 0)) {
      continue;
    }
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > 0) {
      const key = String(value);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

const priceExpression =
  /(?:selling\s+price|retail\s+price|price|سعر(?:\s+البيع)?|السعر)\s*(?:(?:is|:|=|هو|قيمته)\s*)?(?:EGP\s*|جنيه(?:\s+مصري)?\s*)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/giu;
const compareAtExpression =
  /(?:compare[\s-]*at\s+price|original\s+price|السعر\s+قبل\s+الخصم)\s*(?:(?:is|:|=|هو|قيمته)\s*)?(?:EGP\s*|جنيه(?:\s+مصري)?\s*)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/giu;
const compareAtWithAmountExpression =
  /(?:compare[\s-]*at\s+price|original\s+price|السعر\s+قبل\s+الخصم)\s*(?:(?:is|:|=|هو|قيمته)\s*)?(?:EGP\s*|جنيه(?:\s+مصري)?\s*)?-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/giu;
const costExpression =
  /(?:unit\s+cost|cost(?:\s+price)?|تكلفة(?:\s+الوحدة)?|التكلفة)\s*(?:(?:is|of|:|=|هو|قيمتها)\s*)?(?:EGP\s*|جنيه(?:\s+مصري)?\s*)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/giu;
const stockExpression =
  /(?:stock(?:\s+quantity)?|inventory(?:\s+quantity)?|quantity|qty|المخزون|كمية(?:\s+المخزون)?|الكمية)\s*(?:(?:is|of|:|=|هو|عددها)\s*)?(-?\d{1,3}(?:,\d{3})*|-?\d+)/giu;

function safeExplicitMoney(
  value: string | null,
  explicitValues: ReadonlySet<string>,
  maximum: bigint,
) {
  if (!value) {
    return null;
  }
  const parsed = parseEgpToPiasters(value);
  if (
    parsed === null ||
    parsed > maximum ||
    !explicitValues.has(parsed.toString())
  ) {
    return null;
  }
  return formatPiastersAsEgp(parsed);
}

function scrubModelValues(
  draft: ProductAiDraft,
  prompt: string,
  isOwner: boolean,
) {
  const promptWithoutCompareAt = prompt.replace(
    compareAtWithAmountExpression,
    "",
  );
  const explicitPrices = new Set<string>();
  for (const value of findLabeledNumbers(
    promptWithoutCompareAt,
    priceExpression,
  )) {
    const parsed = parseEgpToPiasters(value);
    if (parsed !== null) {
      explicitPrices.add(parsed.toString());
    }
  }
  const explicitCompareAt = new Set<string>();
  for (const value of findLabeledNumbers(prompt, compareAtExpression)) {
    const parsed = parseEgpToPiasters(value);
    if (parsed !== null) {
      explicitCompareAt.add(parsed.toString());
    }
  }
  const explicitCosts = new Set<string>();
  for (const value of findLabeledNumbers(prompt, costExpression)) {
    const parsed = parseEgpToPiasters(value);
    if (parsed !== null) {
      explicitCosts.add(parsed.toString());
    }
  }
  const explicitStock = findLabeledNumbers(prompt, stockExpression);
  const warnings: string[] = [];
  const availableMeasurements = findExplicitMeasurementValues(prompt);
  const usedMeasurements = new Map<string, number>();
  const measurementsAreExplicit =
    draft.measurements_cm?.every((group) =>
      group.measurements.every((measurement) => {
        const key = String(measurement.value_cm);
        const nextCount = (usedMeasurements.get(key) ?? 0) + 1;
        usedMeasurements.set(key, nextCount);
        return nextCount <= (availableMeasurements.get(key) ?? 0);
      }),
    ) ?? true;
  const measurements =
    measurementsAreExplicit ? draft.measurements_cm : null;
  if (draft.measurements_cm && measurementsAreExplicit) {
    warnings.push("measurements_need_confirmation");
  } else if (draft.measurements_cm) {
    warnings.push("measurements_unknown");
  }

  const variants = draft.variants.map((variant) => {
    const price = safeExplicitMoney(
      variant.price_egp_string,
      explicitPrices,
      MAX_VARIANT_PRICE_PIASTERS,
    );
    const compareAt = safeExplicitMoney(
      variant.compare_at_egp_string,
      explicitCompareAt,
      MAX_VARIANT_PRICE_PIASTERS,
    );
    const cost = isOwner
      ? safeExplicitMoney(
          variant.unit_cost_egp_string,
          explicitCosts,
          BigInt("9223372036854775807"),
        )
      : null;
    const stock =
      variant.stock_qty !== null &&
      Number.isSafeInteger(variant.stock_qty) &&
      variant.stock_qty <= maximumInventoryQuantity &&
      explicitStock.has(String(variant.stock_qty))
        ? variant.stock_qty
        : null;

    if (variant.price_egp_string && !price) {
      warnings.push("price_needs_confirmation");
    }
    if (variant.stock_qty !== null && stock === null) {
      warnings.push("stock_needs_confirmation");
    }
    if (isOwner && variant.unit_cost_egp_string && !cost) {
      warnings.push("cost_needs_confirmation");
    }
    if (variant.compare_at_egp_string && !compareAt) {
      warnings.push("compare_at_not_saved");
    }

    return {
      ...variant,
      price_egp_string: price,
      compare_at_egp_string: compareAt,
      stock_qty: stock,
      unit_cost_egp_string: cost,
    };
  });

  if (!variants.some((variant) => variant.price_egp_string !== null)) {
    warnings.push("price_unknown");
  }
  if (!variants.some((variant) => variant.stock_qty !== null)) {
    warnings.push("stock_unknown");
  }
  if (
    isOwner &&
    !variants.some((variant) => variant.unit_cost_egp_string !== null)
  ) {
    warnings.push("cost_unknown");
  }
  if (draft.product_type === "fragrance") {
    warnings.push("fragrance_compliance_required");
  }
  warnings.push("image_alt_not_saved");

  const typeSpecificDraft =
    draft.product_type === "fragrance"
      ? {
          ...draft,
          fabric_details_ar: null,
          fabric_details_en: null,
          care_instructions_ar: null,
          care_instructions_en: null,
          fit_note_ar: null,
          fit_note_en: null,
          model_info_ar: null,
          model_info_en: null,
          measurements_cm: null,
        }
      : { ...draft, measurements_cm: measurements };
  return {
    draft: productAiDraftSchema.parse({
      ...typeSpecificDraft,
      variants,
      missing_info_warnings: [
        ...new Set(warnings),
        ...draft.missing_info_warnings,
      ].slice(0, 20),
    }),
    warnings: [...new Set(warnings)],
  };
}

async function loadSelectedImageRows(
  supabase: AdminSupabaseClient,
  ids: readonly string[],
) {
  const { data, error } = await supabase
    .from("media_assets")
    .select("id, storage_path, mime_type, file_size_bytes")
    .in("id", [...ids]);
  if (error) {
    console.error("AI Studio selected-media query failed", {
      code: error.code,
    });
    return null;
  }

  const rows = aiImageRowSchema.array().safeParse(data);
  if (!rows.success || rows.data.length !== ids.length) {
    return null;
  }
  const byId = new Map(rows.data.map((row) => [row.id, row]));
  const ordered = ids.map((id) => byId.get(id));
  if (ordered.some((row) => !row)) {
    return null;
  }

  let totalBytes = 0;
  for (const row of ordered) {
    if (!row) {
      return null;
    }
    totalBytes += row.file_size_bytes;
  }
  if (totalBytes > maximumTotalImageBytes) {
    return null;
  }
  return ordered.filter(
    (row): row is z.infer<typeof aiImageRowSchema> => row !== undefined,
  );
}

async function loadSelectedImages(
  supabase: AdminSupabaseClient,
  ids: readonly string[],
) {
  const ordered = await loadSelectedImageRows(supabase, ids);
  if (!ordered) {
    return null;
  }
  const images: Array<{
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    bytes: Uint8Array;
  }> = [];
  for (const row of ordered) {
    let file: Blob | null = null;
    let downloadError: unknown = null;
    try {
      const result = await supabase.storage
        .from(MEDIA_BUCKET)
        .download(row.storage_path);
      file = result.data;
      downloadError = result.error;
    } catch {
      console.error("AI Studio selected-media download failed", {
        assetId: row.id,
      });
      return null;
    }
    if (downloadError || !file || file.size !== row.file_size_bytes) {
      console.error("AI Studio selected-media download failed", {
        assetId: row.id,
      });
      return null;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      console.error("AI Studio media file could not be read", {
        assetId: row.id,
      });
      return null;
    }
    if (
      bytes.length !== row.file_size_bytes ||
      !hasImageSignature(row.mime_type, bytes)
    ) {
      return null;
    }
    images.push({ mimeType: row.mime_type, bytes });
  }
  return images;
}

async function loadTaxonomy(
  supabase: AdminSupabaseClient,
) {
  const [categoryResult, collectionResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name_ar, name_en, status")
      .eq("status", "published")
      .order("sort_order", { ascending: true })
      .limit(500),
    supabase
      .from("collections")
      .select("id, name_ar, name_en, status")
      .eq("status", "published")
      .order("sort_order", { ascending: true })
      .limit(500),
  ]);
  if (categoryResult.error || collectionResult.error) {
    console.error("AI Studio taxonomy query failed", {
      categoryCode: categoryResult.error?.code,
      collectionCode: collectionResult.error?.code,
    });
    return null;
  }
  const categories = taxonomyRowSchema.array().safeParse(categoryResult.data);
  const collections = taxonomyRowSchema.array().safeParse(collectionResult.data);
  if (!categories.success || !collections.success) {
    return null;
  }
  const options = (rows: typeof categories.data): ProductAiTaxonomyOption[] =>
    rows.map(({ id, name_ar, name_en }) => ({ id, name_ar, name_en }));
  return {
    categories: options(categories.data),
    collections: options(collections.data),
  };
}

export async function generateProductAiDraftAction(input: unknown) {
  const parsed = productAiGenerateInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, code: "invalid" as const };
  }
  const access = await requireAdminRole(catalogRoles, parsed.data.locale);
  if (access.status === "not_configured") {
    return { ok: false as const, code: "not_configured" as const };
  }

  const config = getProductAiProviderConfig();
  if (!config.ok) {
    return {
      ok: false as const,
      code: config.code,
      requiredEnv: config.requiredEnv,
    };
  }

  const [images, taxonomy] = await Promise.all([
    loadSelectedImages(access.supabase, parsed.data.mediaAssetIds),
    loadTaxonomy(access.supabase),
  ]);
  if (!images) {
    return { ok: false as const, code: "invalid_media" as const };
  }
  if (!taxonomy) {
    return { ok: false as const, code: "unavailable" as const };
  }

  const providerResult = await generateProductAiContent({
    config,
    prompt: parsed.data.prompt,
    categories: taxonomy.categories,
    collections: taxonomy.collections,
    images,
  });
  if (!providerResult.ok) {
    return { ok: false as const, code: providerResult.code };
  }
  const output = productAiDraftSchema.safeParse(providerResult.value);
  if (!output.success) {
    console.error("AI Studio structured output validation failed", {
      issues: output.error.issues.length,
    });
    return { ok: false as const, code: "invalid_response" as const };
  }
  const categoryIds = new Set(taxonomy.categories.map(({ id }) => id));
  const collectionIds = new Set(taxonomy.collections.map(({ id }) => id));
  if (
    output.data.suggested_category_ids.some((id) => !categoryIds.has(id)) ||
    output.data.suggested_collection_ids.some(
      (id) => !collectionIds.has(id),
    )
  ) {
    return { ok: false as const, code: "invalid_response" as const };
  }

  const scrubbed = scrubModelValues(
    output.data,
    parsed.data.prompt,
    access.role === "owner",
  );
  return {
    ok: true as const,
    draft: scrubbed.draft,
    categories: taxonomy.categories,
    collections: taxonomy.collections,
    warnings: scrubbed.warnings,
    canEditUnitCosts: access.role === "owner",
  };
}

function databaseErrorCode(error: { code?: string; message: string }): CatalogErrorCode {
  return mapDatabaseError(error);
}

function parseMoneyField(value: string | null) {
  if (value === null || value.trim() === "") {
    return { ok: true as const, value: null };
  }
  const parsed = parseEgpToPiasters(value);
  if (parsed === null || parsed > MAX_VARIANT_PRICE_PIASTERS) {
    return { ok: false as const };
  }
  return { ok: true as const, value: parsed };
}

function buildProductDetails(
  input: ProductAiDraft,
  measurementsJson: string | null,
  fragranceDetails: ProductAiSaveInput["fragranceDetails"],
) {
  let measurements: unknown;
  if (measurementsJson?.trim()) {
    try {
      measurements = JSON.parse(measurementsJson);
    } catch {
      return null;
    }
  }

  const rawDetails =
    input.product_type === "fashion"
      ? {
          kind: "fashion",
          fabric_ar: input.fabric_details_ar || undefined,
          fabric_en: input.fabric_details_en || undefined,
          care_ar: input.care_instructions_ar || undefined,
          care_en: input.care_instructions_en || undefined,
          fit_note_ar: input.fit_note_ar || undefined,
          fit_note_en: input.fit_note_en || undefined,
          origin_country_ar: input.origin_ar || undefined,
          origin_country_en: input.origin_en || undefined,
          model_info_ar: input.model_info_ar || undefined,
          model_info_en: input.model_info_en || undefined,
          measurements_cm: measurements ?? input.measurements_cm ?? undefined,
        }
      : {
          kind: "fragrance",
          ...fragranceDetails,
          origin_country_ar: input.origin_ar || undefined,
          origin_country_en: input.origin_en || undefined,
        };
  const parsed = productTypeDetailsSchema.safeParse(rawDetails);
  return parsed.success ? parsed.data : null;
}

function databaseUniqueIds(ids: readonly string[]) {
  return [...new Set(ids)];
}

async function verifySelectedRelations(
  supabase: AdminSupabaseClient,
  categoryIds: readonly string[],
  collectionIds: readonly string[],
) {
  const [categories, collections] = await Promise.all([
    categoryIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("categories")
          .select("id")
          .in("id", [...categoryIds])
          .eq("status", "published"),
    collectionIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("collections")
          .select("id")
          .in("id", [...collectionIds])
          .eq("status", "published"),
  ]);
  if (categories.error || collections.error) {
    return false;
  }
  return (
    (categories.data?.length ?? 0) === categoryIds.length &&
    (collections.data?.length ?? 0) === collectionIds.length
  );
}

export async function saveProductAiDraftAction(input: unknown) {
  const parsed = productAiSaveInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, code: "invalid" as const };
  }
  const access = await requireAdminRole(catalogRoles, parsed.data.locale);
  if (access.status === "not_configured") {
    return { ok: false as const, code: "not_configured" as const };
  }
  const { draft } = parsed.data;
  if (
    access.role !== "owner" &&
    draft.variants.some((variant) => Boolean(variant.unit_cost_egp_string))
  ) {
    return { ok: false as const, code: "owner_required" as const };
  }
  if (parsed.data.publish) {
    const positivePriceExists = draft.variants.some((variant) => {
      const money = parseMoneyField(variant.price_egp_string);
      return money.ok && money.value !== null && money.value > BigInt(0);
    });
    if (!positivePriceExists) {
      return { ok: false as const, code: "invalid_money" as const };
    }
    if (draft.product_type === "fragrance") {
      if (process.env.HARD_LOCK_FRAGRANCE_SALES === "true") {
        return { ok: false as const, code: "locked" as const };
      }
      const { data: settings, error: settingsError } = await access.supabase
        .from("site_settings")
        .select("fragrance_sales_enabled")
        .eq("id", 1)
        .maybeSingle();
      if (settingsError) {
        console.error("AI Studio fragrance setting query failed", {
          code: settingsError.code,
        });
        return { ok: false as const, code: "unavailable" as const };
      }
      if (!settings?.fragrance_sales_enabled) {
        return { ok: false as const, code: "locked" as const };
      }
    }
  }

  const productDetails = buildProductDetails(
    draft,
    parsed.data.measurementsJson,
    parsed.data.fragranceDetails,
  );
  if (!productDetails) {
    return { ok: false as const, code: "invalid" as const };
  }
  const productInput = productFormSchema.safeParse({
    locale: parsed.data.locale,
    productType: draft.product_type,
    slug: draft.slug,
    nameAr: draft.title_ar,
    nameEn: draft.title_en,
    descriptionAr: draft.description_ar,
    descriptionEn: draft.description_en,
    status: "draft",
  });
  if (!productInput.success) {
    return { ok: false as const, code: "invalid" as const };
  }

  const validRelations = await verifySelectedRelations(
    access.supabase,
    databaseUniqueIds(parsed.data.categoryIds),
    databaseUniqueIds(parsed.data.collectionIds),
  );
  if (!validRelations) {
    return { ok: false as const, code: "referenced" as const };
  }
  const selectedImages = await loadSelectedImageRows(
    access.supabase,
    parsed.data.mediaAssetIds,
  );
  if (!selectedImages) {
    return { ok: false as const, code: "invalid_media" as const };
  }
  const primaryAltInput = parsed.data.updatePrimaryImageAlt
    ? mediaAltInputSchema.safeParse({
        locale: access.locale,
        id: parsed.data.mediaAssetIds[0],
        altAr: draft.image_alt_ar,
        altEn: draft.image_alt_en,
      })
    : null;
  if (primaryAltInput && !primaryAltInput.success) {
    return { ok: false as const, code: "invalid" as const };
  }

  const preparedVariants: Array<{
    sku: string;
    size_label: string | null;
    volume_ml: number | null;
    price_piasters: string;
    attributes: Record<string, string>;
    is_active: true;
    stock: number;
    unitCostPiasters: string | null;
  }> = [];
  for (const variant of draft.variants) {
    const price = parseMoneyField(variant.price_egp_string);
    const compareAt = parseMoneyField(variant.compare_at_egp_string);
    const unitCost =
      variant.unit_cost_egp_string && access.role === "owner"
        ? parseEgpToPiasters(variant.unit_cost_egp_string)
        : null;
    if (
      !price.ok ||
      !compareAt.ok ||
      (variant.unit_cost_egp_string &&
        access.role === "owner" &&
        unitCost === null)
    ) {
      return { ok: false as const, code: "invalid_money" as const };
    }
    if (variant.stock_qty !== null && variant.stock_qty > maximumInventoryQuantity) {
      return { ok: false as const, code: "invalid" as const };
    }
    if (price.value === null) {
      continue;
    }
    const sku = variant.sku_suggestion?.trim();
    if (!sku) {
      return { ok: false as const, code: "invalid" as const };
    }
    let sizeLabel: string | null = null;
    let volumeMl: number | null = null;
    if (draft.product_type === "fashion") {
      sizeLabel = variant.size?.trim() || null;
    } else {
      const rawVolume = variant.volume_ml?.trim() ?? "";
      if (!/^\d+(?:\.\d{1,2})?$/.test(rawVolume)) {
        return { ok: false as const, code: "invalid" as const };
      }
      volumeMl = Number(rawVolume);
      if (!Number.isFinite(volumeMl) || volumeMl < 0.01 || volumeMl > 10000) {
        return { ok: false as const, code: "invalid" as const };
      }
    }
    const variantInput = variantFormSchema
      .omit({ productId: true })
      .safeParse({
        locale: parsed.data.locale,
        sku,
        sizeLabel: sizeLabel ?? "",
        volumeMl: volumeMl === null ? "" : String(volumeMl),
        priceEgp: variant.price_egp_string,
        colorAr: variant.color_ar ?? "",
        colorEn: variant.color_en ?? "",
        isActive: "true",
      });
    if (!variantInput.success) {
      return { ok: false as const, code: "invalid" as const };
    }
    const attributes: Record<string, string> = {};
    if (variantInput.data.colorAr) {
      attributes.color_ar = variantInput.data.colorAr;
    }
    if (variantInput.data.colorEn) {
      attributes.color_en = variantInput.data.colorEn;
    }
    preparedVariants.push({
      sku: variantInput.data.sku,
      size_label: sizeLabel,
      volume_ml: volumeMl,
      price_piasters: price.value.toString(),
      attributes,
      is_active: true,
      stock: variant.stock_qty ?? 0,
      unitCostPiasters: unitCost?.toString() ?? null,
    });
  }
  if (parsed.data.publish && !preparedVariants.some((variant) => BigInt(variant.price_piasters) > BigInt(0))) {
    return { ok: false as const, code: "invalid_money" as const };
  }

  const { data: product, error: productError } = await access.supabase
    .from("products")
    .insert({
      slug: productInput.data.slug,
      product_type: productInput.data.productType,
      name_ar: productInput.data.nameAr,
      name_en: productInput.data.nameEn,
      description_ar: productInput.data.descriptionAr,
      description_en: productInput.data.descriptionEn,
      product_details: productDetails,
      status: "draft",
      created_by: access.userId,
    })
    .select("id, slug")
    .single();
  if (productError || !product) {
    return {
      ok: false as const,
      code: productError ? databaseErrorCode(productError) : "unavailable",
    };
  }
  const productId = product.id;

  const partialFailure = (code: CatalogErrorCode) => ({
    ok: false as const,
    code: "partial" as const,
    reason: code,
    productId,
  });

  const relationInput = productRelationsSchema.safeParse({
    locale: access.locale,
    productId,
    categoryIds: parsed.data.categoryIds,
    primaryCategoryId: parsed.data.categoryIds[0] ?? null,
    collectionIds: parsed.data.collectionIds,
  });
  const galleryInput = productGallerySchema.safeParse({
    locale: access.locale,
    productId,
    items: parsed.data.mediaAssetIds.map((mediaAssetId, sortOrder) => ({
      mediaAssetId,
      sortOrder,
      isPrimary: sortOrder === 0,
    })),
  });
  if (!relationInput.success || !galleryInput.success) {
    return partialFailure("invalid");
  }

  if (parsed.data.categoryIds.length > 0) {
    const { error } = await access.supabase
      .from("product_categories")
      .insert(
        relationInput.data.categoryIds.map((categoryId) => ({
          product_id: relationInput.data.productId,
          category_id: categoryId,
          is_primary: categoryId === relationInput.data.primaryCategoryId,
        })),
      );
    if (error) {
      return partialFailure(databaseErrorCode(error));
    }
  }
  if (parsed.data.collectionIds.length > 0) {
    const { error } = await access.supabase
      .from("collection_products")
      .insert(
        relationInput.data.collectionIds.map((collectionId, index) => ({
          product_id: relationInput.data.productId,
          collection_id: collectionId,
          sort_order: index,
        })),
      );
    if (error) {
      return partialFailure(databaseErrorCode(error));
    }
  }
  const { error: galleryError } = await access.supabase
    .from("product_media")
    .insert(
      galleryInput.data.items.map((item) => ({
        product_id: galleryInput.data.productId,
        media_asset_id: item.mediaAssetId,
        sort_order: item.sortOrder,
        is_primary: item.isPrimary,
      })),
    );
  if (galleryError) {
    return partialFailure(databaseErrorCode(galleryError));
  }
  if (primaryAltInput?.success) {
    const { data: updatedAsset, error } = await access.supabase
      .from("media_assets")
      .update({
        alt_ar: primaryAltInput.data.altAr,
        alt_en: primaryAltInput.data.altEn,
      })
      .eq("id", primaryAltInput.data.id)
      .select("id")
      .maybeSingle();
    if (error || !updatedAsset) {
      return partialFailure(
        error ? databaseErrorCode(error) : "unavailable",
      );
    }
  }

  const variantIdsBySku = new Map<string, string>();
  if (preparedVariants.length > 0) {
    const { data: createdVariants, error: variantError } = await access.supabase
      .from("product_variants")
      .insert(
        preparedVariants.map((variant) => ({
            sku: variant.sku,
            size_label: variant.size_label,
            volume_ml: variant.volume_ml,
            price_piasters: variant.price_piasters,
            attributes: variant.attributes,
            is_active: variant.is_active,
            product_id: productId,
          })),
      )
      .select("id, sku");
    if (variantError || !createdVariants) {
      return partialFailure(
        variantError ? databaseErrorCode(variantError) : "unavailable",
      );
    }
    for (const row of createdVariants) {
      variantIdsBySku.set(row.sku, row.id);
    }
    for (const variant of preparedVariants) {
      const variantId = variantIdsBySku.get(variant.sku);
      if (!variantId) {
        return partialFailure("unavailable");
      }
      if (variant.stock > 0) {
        const { error } = await access.supabase.rpc("adjust_inventory", {
          p_variant_id: variantId,
          p_on_hand_delta: variant.stock,
          p_reason: "Initial stock entered in Product Studio",
          p_reference: `Product ${productId}`,
        });
        if (error) {
          return partialFailure(databaseErrorCode(error));
        }
      }
      if (variant.unitCostPiasters !== null && access.role === "owner") {
        const costResult = await saveOwnerVariantCost(
          access.locale,
          variantId,
          formatPiastersAsEgp(variant.unitCostPiasters),
        );
        if (!costResult.ok) {
          return partialFailure(
            costResult.code === "invalid_money" ? "invalid_money" : "unavailable",
          );
        }
      }
    }
  }

  if (parsed.data.publish) {
    const { error: publishError } = await access.supabase
      .from("products")
      .update({ status: "published" })
      .eq("id", productId);
    if (publishError) {
      return partialFailure(databaseErrorCode(publishError));
    }
  }

  revalidateAdminProducts(access.locale, product.slug);
  redirect(`/${access.locale}/admin/products/${productId}`);
}
