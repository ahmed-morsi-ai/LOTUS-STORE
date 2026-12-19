"use server";

import { z } from "zod";
import { requireAdminRole } from "@/lib/auth/admin";
import {
  fragranceProductDetailsSchema,
  fashionProductDetailsSchema,
  productDetailsSchema,
} from "@/modules/catalog/product-details";
import { parseEgpToPiasters, MAX_VARIANT_PRICE_PIASTERS } from "@/modules/admin/money";
import {
  fragranceComplianceSchema,
  inventoryAdjustmentSchema,
  productFormSchema,
  productGallerySchema,
  productRelationsSchema,
  productTypeSchema,
  purchasabilitySchema,
  variantFormSchema,
} from "@/modules/admin/product-contract";
import { saveOwnerVariantCost } from "@/modules/admin/product-costs";
import { revalidateAdminProducts } from "@/modules/admin/revalidation";

type ProductActionResult =
  | Readonly<{ ok: true; id?: string; slug?: string }>
  | Readonly<{
      ok: false;
      code:
        | "invalid"
        | "invalid_money"
        | "not_configured"
        | "unavailable"
        | "duplicate"
        | "referenced"
        | "missing"
        | "reserved"
        | "locked"
        | "compliance_required";
    }>;

const localeSchema = z.enum(["ar", "en"]);
const productRoleSet = ["owner", "catalog_manager"] as const;
const relationRowSchema = z.object({
  product_id: z.string().uuid(),
  category_id: z.string().uuid(),
  is_primary: z.boolean(),
});
const collectionRelationRowSchema = z.object({
  product_id: z.string().uuid(),
  collection_id: z.string().uuid(),
  sort_order: z.number().int().safe(),
});
const galleryRowSchema = z.object({
  product_id: z.string().uuid(),
  media_asset_id: z.string().uuid(),
  sort_order: z.number().int().safe(),
  is_primary: z.boolean(),
});

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function formStringArray(formData: FormData, key: string) {
  const values = formData.getAll(key);
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") {
      return null;
    }
    result.push(value);
  }
  return result;
}

function optionalText(value: string) {
  return value.trim() || undefined;
}

function optionalJson(
  formData: FormData,
  key: string,
): Readonly<{ ok: true; value?: unknown }> | Readonly<{ ok: false }> {
  const raw = formString(formData, key).trim();
  if (!raw) {
    return { ok: true };
  }
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

function noteLines(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function buildProductDetails(
  formData: FormData,
  productType: "fashion" | "fragrance",
) {
  const details: Record<string, unknown> = { kind: productType };
  const jsonKeys =
    productType === "fashion"
      ? ["measurements_cm", "custom_attributes"]
      : ["custom_attributes"];
  const jsonFields = new Map<string, unknown>();
  for (const key of jsonKeys) {
    const parsed = optionalJson(formData, key);
    if (!parsed.ok) {
      return null;
    }
    if (parsed.value !== undefined) {
      jsonFields.set(key, parsed.value);
    }
  }

  if (productType === "fashion") {
    for (const key of [
      "fabric_ar",
      "fabric_en",
      "care_ar",
      "care_en",
      "fit_note_ar",
      "fit_note_en",
      "origin_country_ar",
      "origin_country_en",
      "model_info_ar",
      "model_info_en",
    ]) {
      const value = optionalText(formString(formData, key));
      if (value !== undefined) {
        details[key] = value;
      }
    }
  } else {
    for (const key of [
      "concentration_ar",
      "concentration_en",
      "usage_ar",
      "usage_en",
      "ingredients_ar",
      "ingredients_en",
      "warnings_ar",
      "warnings_en",
      "origin_country_ar",
      "origin_country_en",
      "shelf_life_ar",
      "shelf_life_en",
      "manufacturer_label_ar",
      "manufacturer_label_en",
    ]) {
      const value = optionalText(formString(formData, key));
      if (value !== undefined) {
        details[key] = value;
      }
    }

    const notes: Record<string, { ar: string[]; en: string[] }> = {};
    for (const tier of ["top", "middle", "base"]) {
      const ar = noteLines(formString(formData, `notes_${tier}_ar`));
      const en = noteLines(formString(formData, `notes_${tier}_en`));
      if (ar.length > 0 || en.length > 0) {
        notes[tier] = { ar, en };
      }
    }
    if (Object.keys(notes).length > 0) {
      details.notes = notes;
    }
  }

  for (const [key, value] of jsonFields) {
    details[key] = value;
  }
  const schema =
    productType === "fashion"
      ? fashionProductDetailsSchema
      : fragranceProductDetailsSchema;
  const parsed = schema.safeParse(details);
  return parsed.success ? productDetailsSchema.parse(parsed.data) : null;
}

function mapDatabaseError(
  error: { code?: string; message: string },
): ProductActionResult {
  console.error("Admin product mutation failed", error);
  if (error.code === "23505") {
    return { ok: false, code: "duplicate" };
  }
  if (error.code === "23503") {
    return { ok: false, code: "referenced" };
  }
  return { ok: false, code: "unavailable" };
}

async function getCatalogAccess(localeValue: unknown) {
  const locale = localeSchema.safeParse(localeValue);
  if (!locale.success) {
    return { ok: false as const, code: "invalid" as const };
  }
  const access = await requireAdminRole(productRoleSet, locale.data);
  if (access.status === "not_configured") {
    return { ok: false as const, code: "not_configured" as const };
  }
  return {
    ok: true as const,
    locale: access.locale,
    role: access.role,
    userId: access.userId,
    supabase: access.supabase,
  };
}

export async function saveProductAction(
  formData: FormData,
): Promise<ProductActionResult> {
  const parsed = productFormSchema.safeParse({
    locale: formString(formData, "locale"),
    id: formString(formData, "id") || undefined,
    productType: formString(formData, "product_type"),
    slug: formString(formData, "slug"),
    nameAr: formString(formData, "name_ar"),
    nameEn: formString(formData, "name_en"),
    descriptionAr: formString(formData, "description_ar"),
    descriptionEn: formString(formData, "description_en"),
    status: formString(formData, "status"),
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }

  let actualProductType = parsed.data.productType;
  if (parsed.data.id) {
    const current = await access.supabase
      .from("products")
      .select("product_type")
      .eq("id", parsed.data.id)
      .maybeSingle();
    if (current.error) {
      console.error("Admin product type query failed", current.error);
      return { ok: false, code: "unavailable" };
    }
    if (!current.data) {
      return { ok: false, code: "missing" };
    }
    const currentType = productTypeSchema.safeParse(current.data.product_type);
    if (!currentType.success || currentType.data !== parsed.data.productType) {
      return { ok: false, code: "invalid" };
    }
    actualProductType = currentType.data;
  }

  const details = buildProductDetails(formData, actualProductType);
  if (!details) {
    return { ok: false, code: "invalid" };
  }

  const values = {
    slug: parsed.data.slug,
    name_ar: parsed.data.nameAr,
    name_en: parsed.data.nameEn,
    description_ar: parsed.data.descriptionAr || null,
    description_en: parsed.data.descriptionEn || null,
    product_details: details,
    status: parsed.data.status,
  };
  const query = parsed.data.id
    ? access.supabase
        .from("products")
        .update(values)
        .eq("id", parsed.data.id)
        .select("id, slug")
        .maybeSingle()
    : access.supabase
        .from("products")
        .insert({
          ...values,
          product_type: actualProductType,
          created_by: access.userId,
        })
        .select("id, slug")
        .single();
  const { data, error } = await query;
  if (error) {
    return mapDatabaseError(error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminProducts(access.locale, data.slug);
  return { ok: true, id: data.id, slug: data.slug };
}

export async function toggleProductStatusAction(
  localeValue: unknown,
  productIdValue: unknown,
): Promise<ProductActionResult> {
  const locale = localeSchema.safeParse(localeValue);
  const productId = z.string().uuid().safeParse(productIdValue);
  if (!locale.success || !productId.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(locale.data);
  if (!access.ok) {
    return access;
  }
  const { data: current, error: loadError } = await access.supabase
    .from("products")
    .select("status, slug")
    .eq("id", productId.data)
    .maybeSingle();
  if (loadError) {
    console.error("Admin product status query failed", loadError);
    return { ok: false, code: "unavailable" };
  }
  if (!current) {
    return { ok: false, code: "missing" };
  }
  const status = z.enum(["draft", "published", "archived"]).safeParse(current.status);
  if (!status.success) {
    return { ok: false, code: "unavailable" };
  }
  const nextStatus = status.data === "published" ? "draft" : "published";
  const { error } = await access.supabase
    .from("products")
    .update({ status: nextStatus })
    .eq("id", productId.data);
  if (error) {
    return mapDatabaseError(error);
  }
  revalidateAdminProducts(access.locale, current.slug);
  return { ok: true };
}

export async function archiveProductAction(
  localeValue: unknown,
  productIdValue: unknown,
): Promise<ProductActionResult> {
  const locale = localeSchema.safeParse(localeValue);
  const productId = z.string().uuid().safeParse(productIdValue);
  if (!locale.success || !productId.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(locale.data);
  if (!access.ok) {
    return access;
  }
  const { data, error } = await access.supabase
    .from("products")
    .update({ status: "archived" })
    .eq("id", productId.data)
    .select("id, slug")
    .maybeSingle();
  if (error) {
    return mapDatabaseError(error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminProducts(access.locale, data.slug);
  return { ok: true };
}

export async function deleteProductAction(
  localeValue: unknown,
  productIdValue: unknown,
): Promise<ProductActionResult> {
  const locale = localeSchema.safeParse(localeValue);
  const productId = z.string().uuid().safeParse(productIdValue);
  if (!locale.success || !productId.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(locale.data);
  if (!access.ok) {
    return access;
  }
  const [variantsResult, collectionResult] = await Promise.all([
    access.supabase
      .from("product_variants")
      .select("id")
      .eq("product_id", productId.data)
      .limit(1),
    access.supabase
      .from("collection_products")
      .select("collection_id")
      .eq("product_id", productId.data)
      .limit(1),
  ]);
  const referenceError = variantsResult.error ?? collectionResult.error;
  if (referenceError) {
    console.error("Admin product reference query failed", referenceError);
    return { ok: false, code: "unavailable" };
  }
  if (
    (variantsResult.data?.length ?? 0) > 0 ||
    (collectionResult.data?.length ?? 0) > 0
  ) {
    return { ok: false, code: "referenced" };
  }

  const { data, error } = await access.supabase
    .from("products")
    .delete()
    .eq("id", productId.data)
    .select("id, slug")
    .maybeSingle();
  if (error) {
    return error.code === "23503"
      ? { ok: false, code: "referenced" }
      : mapDatabaseError(error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminProducts(access.locale, data.slug);
  return { ok: true };
}

export async function saveProductRelationsAction(
  formData: FormData,
): Promise<ProductActionResult> {
  const categoryIds = formStringArray(formData, "category_id");
  const collectionIds = formStringArray(formData, "collection_id");
  if (!categoryIds || !collectionIds) {
    return { ok: false, code: "invalid" };
  }
  const parsed = productRelationsSchema.safeParse({
    locale: formString(formData, "locale"),
    productId: formString(formData, "product_id"),
    categoryIds,
    primaryCategoryId: formString(formData, "primary_category_id") || null,
    collectionIds,
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }

  const [productResult, categoryResult, collectionResult, oldCategoriesResult, oldCollectionsResult] =
    await Promise.all([
      access.supabase.from("products").select("id, slug").eq("id", parsed.data.productId).maybeSingle(),
      parsed.data.categoryIds.length
        ? access.supabase.from("categories").select("id").in("id", parsed.data.categoryIds)
        : Promise.resolve({ data: [], error: null }),
      parsed.data.collectionIds.length
        ? access.supabase.from("collections").select("id").in("id", parsed.data.collectionIds)
        : Promise.resolve({ data: [], error: null }),
      access.supabase
        .from("product_categories")
        .select("product_id, category_id, is_primary")
        .eq("product_id", parsed.data.productId),
      access.supabase
        .from("collection_products")
        .select("product_id, collection_id, sort_order")
        .eq("product_id", parsed.data.productId),
    ]);
  const queryError = [
    productResult.error,
    categoryResult.error,
    collectionResult.error,
    oldCategoriesResult.error,
    oldCollectionsResult.error,
  ].find((error) => error);
  if (queryError) {
    console.error("Admin product relations query failed", queryError);
    return { ok: false, code: "unavailable" };
  }
  if (!productResult.data) {
    return { ok: false, code: "missing" };
  }
  if (
    (categoryResult.data?.length ?? 0) !== parsed.data.categoryIds.length ||
    (collectionResult.data?.length ?? 0) !== parsed.data.collectionIds.length
  ) {
    return { ok: false, code: "referenced" };
  }
  const oldCategories = relationRowSchema.array().safeParse(oldCategoriesResult.data);
  const oldCollections = collectionRelationRowSchema
    .array()
    .safeParse(oldCollectionsResult.data);
  if (!oldCategories.success || !oldCollections.success) {
    console.error("Admin product relation response validation failed");
    return { ok: false, code: "unavailable" };
  }

  const { error: clearPrimaryError } = await access.supabase
    .from("product_categories")
    .update({ is_primary: false })
    .eq("product_id", parsed.data.productId)
    .eq("is_primary", true);
  if (clearPrimaryError) {
    return mapDatabaseError(clearPrimaryError);
  }
  if (parsed.data.categoryIds.length > 0) {
    const { error } = await access.supabase
      .from("product_categories")
      .upsert(
        parsed.data.categoryIds.map((categoryId) => ({
          product_id: parsed.data.productId,
          category_id: categoryId,
          is_primary: categoryId === parsed.data.primaryCategoryId,
        })),
        { onConflict: "product_id,category_id" },
      );
    if (error) {
      const priorPrimary = oldCategories.data.find((item) => item.is_primary);
      if (priorPrimary) {
        const { error: restoreError } = await access.supabase
          .from("product_categories")
          .update({ is_primary: true })
          .eq("product_id", parsed.data.productId)
          .eq("category_id", priorPrimary.category_id);
        if (restoreError) {
          console.error("Admin product primary category rollback failed", restoreError);
        }
      }
      return mapDatabaseError(error);
    }
  }
  for (const oldLink of oldCategories.data) {
    if (!parsed.data.categoryIds.includes(oldLink.category_id)) {
      const { error } = await access.supabase
        .from("product_categories")
        .delete()
        .eq("product_id", parsed.data.productId)
        .eq("category_id", oldLink.category_id);
      if (error) {
        return mapDatabaseError(error);
      }
    }
  }

  if (parsed.data.collectionIds.length > 0) {
    const oldSortOrder = new Map(
      oldCollections.data.map((item) => [item.collection_id, item.sort_order]),
    );
    const { error } = await access.supabase
      .from("collection_products")
      .upsert(
        parsed.data.collectionIds.map((collectionId, index) => ({
          product_id: parsed.data.productId,
          collection_id: collectionId,
          sort_order: oldSortOrder.get(collectionId) ?? index,
        })),
        { onConflict: "collection_id,product_id" },
      );
    if (error) {
      return mapDatabaseError(error);
    }
  }
  for (const oldLink of oldCollections.data) {
    if (!parsed.data.collectionIds.includes(oldLink.collection_id)) {
      const { error } = await access.supabase
        .from("collection_products")
        .delete()
        .eq("product_id", parsed.data.productId)
        .eq("collection_id", oldLink.collection_id);
      if (error) {
        return mapDatabaseError(error);
      }
    }
  }

  revalidateAdminProducts(access.locale, productResult.data.slug);
  return { ok: true };
}

export async function saveProductGalleryAction(
  input: unknown,
): Promise<ProductActionResult> {
  const parsed = productGallerySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }

  const assetIds = parsed.data.items.map((item) => item.mediaAssetId);
  if (assetIds.length > 0) {
    const assetsResult = await access.supabase
      .from("media_assets")
      .select("id")
      .in("id", assetIds);
    if (assetsResult.error) {
      console.error("Admin product gallery media validation failed", assetsResult.error);
      return { ok: false, code: "unavailable" };
    }
    if ((assetsResult.data?.length ?? 0) !== assetIds.length) {
      return { ok: false, code: "referenced" };
    }
  }

  const [productResult, oldGalleryResult] = await Promise.all([
    access.supabase
      .from("products")
      .select("id, slug")
      .eq("id", parsed.data.productId)
      .maybeSingle(),
    access.supabase
      .from("product_media")
      .select("product_id, media_asset_id, sort_order, is_primary")
      .eq("product_id", parsed.data.productId),
  ]);
  if (productResult.error || oldGalleryResult.error) {
    console.error(
      "Admin product gallery query failed",
      productResult.error ?? oldGalleryResult.error,
    );
    return { ok: false, code: "unavailable" };
  }
  if (!productResult.data) {
    return { ok: false, code: "missing" };
  }
  const oldGallery = galleryRowSchema.array().safeParse(oldGalleryResult.data);
  if (!oldGallery.success) {
    console.error("Admin product gallery response validation failed", oldGallery.error);
    return { ok: false, code: "unavailable" };
  }

  if (oldGallery.data.length > 0) {
    const { error } = await access.supabase
      .from("product_media")
      .update({ is_primary: false })
      .eq("product_id", parsed.data.productId);
    if (error) {
      return mapDatabaseError(error);
    }
  }
  if (parsed.data.items.length > 0) {
    const { error } = await access.supabase
      .from("product_media")
      .upsert(
        parsed.data.items.map((item) => ({
          product_id: parsed.data.productId,
          media_asset_id: item.mediaAssetId,
          sort_order: item.sortOrder,
          is_primary: item.isPrimary,
        })),
        { onConflict: "product_id,media_asset_id" },
      );
    if (error) {
      const previousPrimary = oldGallery.data.find((item) => item.is_primary);
      if (previousPrimary) {
        const { error: restoreError } = await access.supabase
          .from("product_media")
          .update({ is_primary: true })
          .eq("product_id", parsed.data.productId)
          .eq("media_asset_id", previousPrimary.media_asset_id);
        if (restoreError) {
          console.error("Admin product gallery rollback failed", restoreError);
        }
      }
      return mapDatabaseError(error);
    }
  }
  for (const oldItem of oldGallery.data) {
    if (!assetIds.includes(oldItem.media_asset_id)) {
      const { error } = await access.supabase
        .from("product_media")
        .delete()
        .eq("product_id", parsed.data.productId)
        .eq("media_asset_id", oldItem.media_asset_id);
      if (error) {
        return mapDatabaseError(error);
      }
    }
  }

  revalidateAdminProducts(access.locale, productResult.data.slug);
  return { ok: true };
}

function parseVariantVolume(
  productType: "fashion" | "fragrance",
  sizeLabel: string,
  rawVolume: string,
) {
  if (productType === "fashion") {
    return rawVolume === "" ? { ok: true as const, value: null } : null;
  }
  if (sizeLabel !== "" || !/^\d{1,5}(?:\.\d{1,2})?$/.test(rawVolume)) {
    return null;
  }
  const volume = Number(rawVolume);
  if (!Number.isFinite(volume) || volume <= 0 || volume > 10000) {
    return null;
  }
  return { ok: true as const, value: volume };
}

export async function saveProductVariantAction(
  formData: FormData,
): Promise<ProductActionResult> {
  const parsed = variantFormSchema.safeParse({
    locale: formString(formData, "locale"),
    productId: formString(formData, "product_id"),
    variantId: formString(formData, "variant_id") || undefined,
    sku: formString(formData, "sku"),
    sizeLabel: formString(formData, "size_label"),
    volumeMl: formString(formData, "volume_ml"),
    priceEgp: formString(formData, "price_egp"),
    colorAr: formString(formData, "color_ar"),
    colorEn: formString(formData, "color_en"),
    isActive: formString(formData, "is_active"),
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }
  const productResult = await access.supabase
    .from("products")
    .select("id, product_type, slug")
    .eq("id", parsed.data.productId)
    .maybeSingle();
  if (productResult.error) {
    console.error("Admin variant product query failed", productResult.error);
    return { ok: false, code: "unavailable" };
  }
  if (!productResult.data) {
    return { ok: false, code: "missing" };
  }
  const productType = productTypeSchema.safeParse(productResult.data.product_type);
  const volume = productType.success
    ? parseVariantVolume(productType.data, parsed.data.sizeLabel, parsed.data.volumeMl)
    : null;
  const price = parseEgpToPiasters(parsed.data.priceEgp);
  if (!productType.success || !volume || price === null) {
    return {
      ok: false,
      code: price === null ? "invalid_money" : "invalid",
    };
  }
  if (price > MAX_VARIANT_PRICE_PIASTERS) {
    return { ok: false, code: "invalid_money" };
  }

  const attributes: Record<string, string> = {};
  if (parsed.data.colorAr) {
    attributes.color_ar = parsed.data.colorAr;
  }
  if (parsed.data.colorEn) {
    attributes.color_en = parsed.data.colorEn;
  }
  const values = {
    sku: parsed.data.sku,
    size_label:
      productType.data === "fashion"
        ? parsed.data.sizeLabel || null
        : null,
    volume_ml: volume.value,
    price_piasters: price.toString(),
    attributes,
    is_active: parsed.data.isActive === "true",
  };

  if (parsed.data.variantId) {
    const variantCheck = await access.supabase
      .from("product_variants")
      .select("id")
      .eq("id", parsed.data.variantId)
      .eq("product_id", parsed.data.productId)
      .maybeSingle();
    if (variantCheck.error) {
      console.error("Admin variant ownership check failed", variantCheck.error);
      return { ok: false, code: "unavailable" };
    }
    if (!variantCheck.data) {
      return { ok: false, code: "missing" };
    }
    const { data, error } = await access.supabase
      .from("product_variants")
      .update(values)
      .eq("id", parsed.data.variantId)
      .select("id")
      .maybeSingle();
    if (error) {
      return mapDatabaseError(error);
    }
    if (!data) {
      return { ok: false, code: "missing" };
    }
  } else {
    const { error } = await access.supabase
      .from("product_variants")
      .insert({
        ...values,
        product_id: parsed.data.productId,
      });
    if (error) {
      return mapDatabaseError(error);
    }
  }

  revalidateAdminProducts(access.locale, productResult.data.slug);
  return { ok: true };
}

export async function toggleProductVariantAction(
  localeValue: unknown,
  variantIdValue: unknown,
  isActiveValue: unknown,
): Promise<ProductActionResult> {
  const locale = localeSchema.safeParse(localeValue);
  const variantId = z.string().uuid().safeParse(variantIdValue);
  const isActive = z.boolean().safeParse(isActiveValue);
  if (!locale.success || !variantId.success || !isActive.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(locale.data);
  if (!access.ok) {
    return access;
  }
  const { data, error } = await access.supabase
    .from("product_variants")
    .update({ is_active: isActive.data })
    .eq("id", variantId.data)
    .select("product_id")
    .maybeSingle();
  if (error) {
    return mapDatabaseError(error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminProducts(access.locale);
  return { ok: true };
}

export async function adjustProductInventoryAction(
  input: unknown,
): Promise<ProductActionResult> {
  const parsed = inventoryAdjustmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const delta = BigInt(parsed.data.onHandDelta);
  if (
    delta === BigInt(0) ||
    delta < BigInt(-2147483648) ||
    delta > BigInt(2147483647)
  ) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }
  const { data: inventory, error: inventoryError } = await access.supabase
    .from("inventory_items")
    .select("on_hand, reserved")
    .eq("variant_id", parsed.data.variantId)
    .maybeSingle();
  if (inventoryError) {
    console.error("Admin inventory adjustment preflight failed", inventoryError);
    return { ok: false, code: "unavailable" };
  }
  if (!inventory) {
    return { ok: false, code: "missing" };
  }
  if (BigInt(inventory.on_hand) + delta < BigInt(inventory.reserved)) {
    return { ok: false, code: "reserved" };
  }
  const { error } = await access.supabase.rpc("adjust_inventory", {
    p_variant_id: parsed.data.variantId,
    p_on_hand_delta: Number(delta),
    p_reason: parsed.data.reason,
    p_reference: parsed.data.reference || null,
  });
  if (error) {
    console.error("Admin inventory adjustment RPC failed", error);
    return error.code === "23514"
      ? { ok: false, code: "reserved" }
      : mapDatabaseError(error);
  }
  revalidateAdminProducts(access.locale);
  return { ok: true };
}

export async function recordFragranceComplianceAction(
  input: unknown,
): Promise<ProductActionResult> {
  const parsed = fragranceComplianceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await requireAdminRole(["owner"], parsed.data.locale);
  if (access.status !== "authorized") {
    return { ok: false, code: "not_configured" };
  }
  const approved = parsed.data.approved === "true";
  if (approved && parsed.data.confirmation !== "true") {
    return { ok: false, code: "invalid" };
  }
  const productResult = await access.supabase
    .from("products")
    .select("id, product_type, slug")
    .eq("id", parsed.data.productId)
    .maybeSingle();
  if (productResult.error) {
    console.error("Admin fragrance compliance product query failed", productResult.error);
    return { ok: false, code: "unavailable" };
  }
  if (!productResult.data || productResult.data.product_type !== "fragrance") {
    return { ok: false, code: "missing" };
  }
  const { error } = await access.supabase.rpc("record_fragrance_compliance", {
    p_product_id: parsed.data.productId,
    p_approved: approved,
    p_compliance_reference: parsed.data.complianceReference || null,
    p_confirmation: parsed.data.confirmation === "true",
  });
  if (error) {
    console.error("Admin fragrance compliance RPC failed", error);
    return { ok: false, code: "unavailable" };
  }
  revalidateAdminProducts(access.locale, productResult.data.slug);
  return { ok: true };
}

export async function setProductPurchasableAction(
  input: unknown,
): Promise<ProductActionResult> {
  const parsed = purchasabilitySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }
  const isPurchasable = parsed.data.isPurchasable === "true";
  const productResult = await access.supabase
    .from("products")
    .select("id, product_type, slug")
    .eq("id", parsed.data.productId)
    .maybeSingle();
  if (productResult.error) {
    console.error("Admin product purchase gate query failed", productResult.error);
    return { ok: false, code: "unavailable" };
  }
  if (!productResult.data) {
    return { ok: false, code: "missing" };
  }

  if (productResult.data.product_type === "fragrance" && isPurchasable) {
    if (process.env.HARD_LOCK_FRAGRANCE_SALES === "true") {
      return { ok: false, code: "locked" };
    }
    if (access.role !== "owner") {
      return { ok: false, code: "locked" };
    }
    const settingsResult = await access.supabase
      .from("site_settings")
      .select("fragrance_sales_enabled")
      .eq("id", 1)
      .maybeSingle();
    if (settingsResult.error) {
      console.error("Admin fragrance sales setting query failed", settingsResult.error);
      return { ok: false, code: "unavailable" };
    }
    if (!settingsResult.data?.fragrance_sales_enabled) {
      return { ok: false, code: "locked" };
    }
    const controlsResult = await access.supabase
      .from("product_sales_controls")
      .select("compliance_status")
      .eq("product_id", parsed.data.productId)
      .maybeSingle();
    if (controlsResult.error) {
      console.error("Admin fragrance compliance status query failed", controlsResult.error);
      return { ok: false, code: "unavailable" };
    }
    if (controlsResult.data?.compliance_status !== "approved") {
      return { ok: false, code: "compliance_required" };
    }
  }

  const { error } = await access.supabase.rpc("set_product_purchasable", {
    p_product_id: parsed.data.productId,
    p_is_purchasable: isPurchasable,
  });
  if (error) {
    console.error("Admin product purchasability RPC failed", error);
    return { ok: false, code: "unavailable" };
  }
  revalidateAdminProducts(access.locale, productResult.data.slug);
  return { ok: true };
}

export async function saveOwnerVariantCostAction(
  locale: unknown,
  variantId: unknown,
  egpAmount: unknown,
) {
  return saveOwnerVariantCost(locale, variantId, egpAmount);
}
