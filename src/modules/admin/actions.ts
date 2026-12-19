"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { publicHttpUrlSchema } from "@/lib/validation/urls";
import { revalidateAdminCatalog } from "@/modules/admin/revalidation";
import {
  adminCategoryFormSchema,
  adminCollectionFormSchema,
  publicationStatusSchema,
} from "@/modules/admin/catalog-contract";
import {
  mediaAltInputSchema,
  mediaAssetSchema,
  mediaAssetViewSchema,
  mediaLibraryQuerySchema,
  mediaMimeSchema,
  type MediaActionResult,
} from "@/modules/admin/media-contract";
import {
  MEDIA_BUCKET,
  listMediaAssets,
} from "@/modules/admin/media-data";
import {
  imageExtensionByMime,
  hasImageSignature,
} from "@/modules/admin/image-signature";
import {
  requireAdminRole,
  type AdminLocale,
  type AdminRole,
  type AdminSupabaseClient,
} from "@/lib/auth/admin";

type CatalogActionResult =
  | Readonly<{ ok: true; id?: string }>
  | Readonly<{
      ok: false;
      code:
        | "invalid"
        | "not_configured"
        | "unavailable"
        | "duplicate"
        | "referenced"
        | "cyclic"
        | "missing";
    }>;

type CatalogAccess =
  | Readonly<{ ok: false; code: "invalid" | "not_configured" }>
  | Readonly<{
      ok: true;
      locale: AdminLocale;
      role: AdminRole;
      userId: string;
      supabase: AdminSupabaseClient;
    }>;

const catalogRoles = ["owner", "catalog_manager"] as const;
const adminLocaleSchema = z.enum(["ar", "en"]);
const uploadFormSchema = z.object({
  locale: adminLocaleSchema,
  altAr: z.string().trim().min(1).max(500),
  altEn: z.string().trim().min(1).max(500),
  file: z.instanceof(File),
});

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function optionalFormUuid(value: string) {
  return value.trim() === "" ? null : value.trim();
}

async function getCatalogAccess(
  localeValue: unknown,
): Promise<CatalogAccess> {
  const locale = adminLocaleSchema.safeParse(localeValue);
  if (!locale.success) {
    return { ok: false, code: "invalid" };
  }

  const access = await requireAdminRole(catalogRoles, locale.data);
  if (access.status === "not_configured") {
    return { ok: false, code: "not_configured" };
  }
  return {
    ok: true,
    locale: access.locale,
    role: access.role,
    userId: access.userId,
    supabase: access.supabase,
  };
}

function mapDatabaseError(
  resource: string,
  error: { code?: string; message: string },
): CatalogActionResult {
  console.error(`Admin ${resource} mutation failed`, error);
  if (error.code === "23505") {
    return { ok: false, code: "duplicate" };
  }
  if (error.code === "23503") {
    return { ok: false, code: "referenced" };
  }
  return { ok: false, code: "unavailable" };
}

function sanitizedOriginalName(fileName: string) {
  const basename = fileName.replace(/\\/g, "/").split("/").pop() ?? "";
  return basename.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 255);
}

async function removeUploadedFile(
  supabase: AdminSupabaseClient,
  storagePath: string,
) {
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .remove([storagePath]);
  if (error) {
    console.error("Admin media upload cleanup failed", error);
    return false;
  }
  return true;
}

export async function listMediaAssetsAction(input: unknown) {
  const parsed = mediaLibraryQuerySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, code: "invalid" as const };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }
  const result = await listMediaAssets(access.supabase, parsed.data);
  if (result.status === "error") {
    return { ok: false as const, code: "unavailable" as const };
  }
  return { ok: true as const, ...result };
}

export async function uploadMediaAction(
  formData: FormData,
): Promise<MediaActionResult> {
  const locale = formString(formData, "locale");
  const access = await getCatalogAccess(locale);
  if (!access.ok) {
    return { ok: false, code: access.code };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, code: "invalid" };
  }
  const mimeType = mediaMimeSchema.safeParse(file.type);
  const parsed = uploadFormSchema.safeParse({
    locale,
    altAr: formString(formData, "alt_ar"),
    altEn: formString(formData, "alt_en"),
    file,
  });
  if (
    !parsed.success ||
    !mimeType.success ||
    file.size < 1 ||
    file.size > 10485760
  ) {
    return { ok: false, code: "invalid" };
  }

  const originalName = sanitizedOriginalName(file.name);
  if (originalName.length === 0) {
    return { ok: false, code: "invalid" };
  }
  const signature = new Uint8Array(
    await file.slice(0, 64).arrayBuffer(),
  );
  if (!hasImageSignature(mimeType.data, signature)) {
    return { ok: false, code: "invalid" };
  }

  const storagePath = `assets/${randomUUID()}.${imageExtensionByMime[mimeType.data]}`;
  const { data: publicUrl } = access.supabase.storage
    .from(MEDIA_BUCKET)
    .getPublicUrl(storagePath);
  const parsedPublicUrl = publicHttpUrlSchema.safeParse(publicUrl.publicUrl);
  if (!parsedPublicUrl.success) {
    console.error("Admin media public URL validation failed", parsedPublicUrl.error);
    return { ok: false, code: "unavailable" };
  }
  const { error: uploadError } = await access.supabase.storage
    .from(MEDIA_BUCKET)
    .upload(storagePath, new Uint8Array(await file.arrayBuffer()), {
      contentType: mimeType.data,
      upsert: false,
    });
  if (uploadError) {
    console.error("Admin media storage upload failed", uploadError);
    return { ok: false, code: "unavailable" };
  }

  const { data, error: insertError } = await access.supabase
    .from("media_assets")
    .insert({
      storage_path: storagePath,
      original_name: originalName,
      mime_type: mimeType.data,
      file_size_bytes: file.size,
      alt_ar: parsed.data.altAr,
      alt_en: parsed.data.altEn,
    })
    .select(
      "id, storage_path, original_name, mime_type, file_size_bytes, alt_ar, alt_en, created_at",
    )
    .single();
  if (insertError) {
    const cleanupOk = await removeUploadedFile(
      access.supabase,
      storagePath,
    );
    if (!cleanupOk) {
      return { ok: false, code: "cleanup_failed" };
    }
    console.error("Admin media metadata insert failed", insertError);
    return {
      ok: false,
      code: insertError.code === "23505" ? "duplicate" : "unavailable",
    };
  }

  const asset = mediaAssetSchema.safeParse(data);
  if (!asset.success) {
    console.error("Admin media metadata validation failed", asset.error);
    const { error: deleteMetadataError } = await access.supabase
      .from("media_assets")
      .delete()
      .eq("storage_path", storagePath);
    if (deleteMetadataError) {
      console.error("Admin media metadata rollback failed", deleteMetadataError);
      return { ok: false, code: "cleanup_failed" };
    }
    const cleanupOk = await removeUploadedFile(
      access.supabase,
      storagePath,
    );
    return cleanupOk
      ? { ok: false, code: "unavailable" }
      : { ok: false, code: "cleanup_failed" };
  }

  const view = mediaAssetViewSchema.safeParse(asset.data);
  if (!view.success) {
    console.error("Admin media view validation failed", view.error);
    return { ok: false, code: "unavailable" };
  }
  revalidateAdminCatalog(access.locale, "media");
  return {
    ok: true,
    asset: {
      ...view.data,
      publicUrl: parsedPublicUrl.data,
    },
  };
}

export async function updateMediaAltAction(
  formData: FormData,
): Promise<MediaActionResult> {
  const parsed = mediaAltInputSchema.safeParse({
    locale: formString(formData, "locale"),
    id: formString(formData, "id"),
    altAr: formString(formData, "alt_ar"),
    altEn: formString(formData, "alt_en"),
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return { ok: false, code: access.code };
  }
  const { data, error } = await access.supabase
    .from("media_assets")
    .update({
      alt_ar: parsed.data.altAr,
      alt_en: parsed.data.altEn,
    })
    .eq("id", parsed.data.id)
    .select(
      "id, storage_path, original_name, mime_type, file_size_bytes, alt_ar, alt_en, created_at",
    )
    .maybeSingle();
  if (error) {
    console.error("Admin media alt-text update failed", error);
    return { ok: false, code: "unavailable" };
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  const asset = mediaAssetSchema.safeParse(data);
  if (!asset.success) {
    console.error("Admin media update response validation failed", asset.error);
    return { ok: false, code: "unavailable" };
  }
  revalidateAdminCatalog(access.locale, "media");
  return { ok: true };
}

export async function deleteMediaAction(
  localeValue: string,
  assetId: string,
): Promise<MediaActionResult> {
  const id = mediaAssetSchema.shape.id.safeParse(assetId);
  const access = await getCatalogAccess(localeValue);
  if (!id.success) {
    return { ok: false, code: "invalid" };
  }
  if (!access.ok) {
    return { ok: false, code: access.code };
  }

  const referenceChecks = await Promise.all([
    access.supabase
      .from("site_settings")
      .select("id")
      .eq("logo_asset_id", id.data)
      .limit(1),
    access.supabase
      .from("categories")
      .select("id")
      .eq("image_asset_id", id.data)
      .limit(1),
    access.supabase
      .from("collections")
      .select("id")
      .eq("image_asset_id", id.data)
      .limit(1),
    access.supabase
      .from("product_media")
      .select("product_id")
      .eq("media_asset_id", id.data)
      .limit(1),
    access.supabase
      .from("cms_content_blocks")
      .select("id")
      .eq("media_asset_id", id.data)
      .limit(1),
  ]);
  const referenceError = referenceChecks.find((result) => result.error);
  if (referenceError?.error) {
    console.error("Admin media reference check failed", referenceError.error);
    return { ok: false, code: "unavailable" };
  }
  if (referenceChecks.some((result) => (result.data?.length ?? 0) > 0)) {
    return { ok: false, code: "in_use" };
  }

  const { data, error } = await access.supabase
    .from("media_assets")
    .delete()
    .eq("id", id.data)
    .select("id, storage_path")
    .maybeSingle();
  if (error) {
    console.error("Admin media metadata delete failed", error);
    return {
      ok: false,
      code: error.code === "23503" ? "in_use" : "unavailable",
    };
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }

  const { error: storageError } = await access.supabase.storage
    .from(MEDIA_BUCKET)
    .remove([data.storage_path]);
  revalidateAdminCatalog(access.locale, "media");
  if (storageError) {
    console.error("Admin media storage delete failed after metadata removal", storageError);
    return { ok: false, code: "storage_cleanup_failed" };
  }
  return { ok: true };
}

async function validateCategoryParent(
  supabase: AdminSupabaseClient,
  parentCategoryId: string | null,
  categoryId: string | undefined,
): Promise<"ok" | "cyclic" | "unavailable"> {
  let currentId = parentCategoryId;
  const visited = new Set<string>();

  while (currentId) {
    if (currentId === categoryId || visited.has(currentId)) {
      return "cyclic";
    }
    visited.add(currentId);
    const { data, error } = await supabase
      .from("categories")
      .select("parent_category_id")
      .eq("id", currentId)
      .maybeSingle();
    if (error) {
      console.error("Admin category parent validation failed", error);
      return "unavailable";
    }
    if (!data) {
      return "unavailable";
    }
    const parent = zNullableUuid.safeParse(data.parent_category_id);
    if (!parent.success) {
      console.error("Admin category parent response validation failed", parent.error);
      return "unavailable";
    }
    currentId = parent.data;
  }
  return "ok";
}

const zNullableUuid = z.string().uuid().nullable();

export async function saveCategoryAction(
  formData: FormData,
): Promise<CatalogActionResult> {
  const parsed = adminCategoryFormSchema.safeParse({
    locale: formString(formData, "locale"),
    id: optionalFormUuid(formString(formData, "id")) ?? undefined,
    parentCategoryId: optionalFormUuid(
      formString(formData, "parent_category_id"),
    ),
    slug: formString(formData, "slug"),
    nameAr: formString(formData, "name_ar"),
    nameEn: formString(formData, "name_en"),
    descriptionAr: formString(formData, "description_ar"),
    descriptionEn: formString(formData, "description_en"),
    imageAssetId: optionalFormUuid(formString(formData, "image_asset_id")),
    status: formString(formData, "status"),
    sortOrder:
      formString(formData, "sort_order") === ""
        ? 0
        : Number(formString(formData, "sort_order")),
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }

  const parentResult = await validateCategoryParent(
    access.supabase,
    parsed.data.parentCategoryId,
    parsed.data.id,
  );
  if (parentResult === "cyclic") {
    return { ok: false, code: "cyclic" };
  }
  if (parentResult === "unavailable") {
    return { ok: false, code: "unavailable" };
  }

  const values = {
    parent_category_id: parsed.data.parentCategoryId,
    slug: parsed.data.slug,
    name_ar: parsed.data.nameAr,
    name_en: parsed.data.nameEn,
    description_ar: parsed.data.descriptionAr || null,
    description_en: parsed.data.descriptionEn || null,
    image_asset_id: parsed.data.imageAssetId,
    status: parsed.data.status,
    sort_order: parsed.data.sortOrder,
  };
  const query = parsed.data.id
    ? access.supabase
        .from("categories")
        .update(values)
        .eq("id", parsed.data.id)
        .select("id")
        .maybeSingle()
    : access.supabase
        .from("categories")
        .insert({ ...values, created_by: access.userId })
        .select("id")
        .single();
  const { data, error } = await query;
  if (error) {
    return mapDatabaseError("category", error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminCatalog(access.locale, "categories");
  return { ok: true, id: data.id };
}

export async function toggleCategoryAction(
  localeValue: string,
  categoryId: string,
): Promise<CatalogActionResult> {
  const id = z.string().uuid().safeParse(categoryId);
  if (!id.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(localeValue);
  if (!access.ok) {
    return access;
  }
  const { data: current, error: loadError } = await access.supabase
    .from("categories")
    .select("status")
    .eq("id", id.data)
    .maybeSingle();
  if (loadError) {
    console.error("Admin category status query failed", loadError);
    return { ok: false, code: "unavailable" };
  }
  if (!current) {
    return { ok: false, code: "missing" };
  }
  const currentStatus = publicationStatusSchema.safeParse(current.status);
  if (!currentStatus.success) {
    console.error("Admin category status validation failed", currentStatus.error);
    return { ok: false, code: "unavailable" };
  }
  const nextStatus =
    currentStatus.data === "published" ? "draft" : "published";
  const { data, error } = await access.supabase
    .from("categories")
    .update({ status: nextStatus })
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error) {
    return mapDatabaseError("category status", error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminCatalog(access.locale, "categories");
  return { ok: true };
}

export async function deleteCategoryAction(
  localeValue: string,
  categoryId: string,
): Promise<CatalogActionResult> {
  const id = z.string().uuid().safeParse(categoryId);
  if (!id.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(localeValue);
  if (!access.ok) {
    return access;
  }

  const checks = await Promise.all([
    access.supabase
      .from("categories")
      .select("id")
      .eq("parent_category_id", id.data)
      .limit(1),
    access.supabase
      .from("product_categories")
      .select("product_id")
      .eq("category_id", id.data)
      .limit(1),
  ]);
  const queryError = checks.find((result) => result.error);
  if (queryError?.error) {
    console.error("Admin category reference check failed", queryError.error);
    return { ok: false, code: "unavailable" };
  }
  if (checks.some((result) => (result.data?.length ?? 0) > 0)) {
    return { ok: false, code: "referenced" };
  }

  const { data, error } = await access.supabase
    .from("categories")
    .delete()
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error) {
    return mapDatabaseError("category delete", error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminCatalog(access.locale, "categories");
  return { ok: true };
}

export async function saveCollectionAction(
  formData: FormData,
): Promise<CatalogActionResult> {
  const parsed = adminCollectionFormSchema.safeParse({
    locale: formString(formData, "locale"),
    id: optionalFormUuid(formString(formData, "id")) ?? undefined,
    slug: formString(formData, "slug"),
    nameAr: formString(formData, "name_ar"),
    nameEn: formString(formData, "name_en"),
    descriptionAr: formString(formData, "description_ar"),
    descriptionEn: formString(formData, "description_en"),
    imageAssetId: optionalFormUuid(formString(formData, "image_asset_id")),
    status: formString(formData, "status"),
    sortOrder:
      formString(formData, "sort_order") === ""
        ? 0
        : Number(formString(formData, "sort_order")),
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(parsed.data.locale);
  if (!access.ok) {
    return access;
  }
  const values = {
    slug: parsed.data.slug,
    name_ar: parsed.data.nameAr,
    name_en: parsed.data.nameEn,
    description_ar: parsed.data.descriptionAr || null,
    description_en: parsed.data.descriptionEn || null,
    image_asset_id: parsed.data.imageAssetId,
    status: parsed.data.status,
    sort_order: parsed.data.sortOrder,
  };
  const query = parsed.data.id
    ? access.supabase
        .from("collections")
        .update(values)
        .eq("id", parsed.data.id)
        .select("id")
        .maybeSingle()
    : access.supabase
        .from("collections")
        .insert({ ...values, created_by: access.userId })
        .select("id")
        .single();
  const { data, error } = await query;
  if (error) {
    return mapDatabaseError("collection", error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminCatalog(access.locale, "collections");
  return { ok: true, id: data.id };
}

export async function toggleCollectionAction(
  localeValue: string,
  collectionId: string,
): Promise<CatalogActionResult> {
  const id = z.string().uuid().safeParse(collectionId);
  if (!id.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(localeValue);
  if (!access.ok) {
    return access;
  }
  const { data: current, error: loadError } = await access.supabase
    .from("collections")
    .select("status")
    .eq("id", id.data)
    .maybeSingle();
  if (loadError) {
    console.error("Admin collection status query failed", loadError);
    return { ok: false, code: "unavailable" };
  }
  if (!current) {
    return { ok: false, code: "missing" };
  }
  const currentStatus = publicationStatusSchema.safeParse(current.status);
  if (!currentStatus.success) {
    console.error("Admin collection status validation failed", currentStatus.error);
    return { ok: false, code: "unavailable" };
  }
  const nextStatus =
    currentStatus.data === "published" ? "draft" : "published";
  const { data, error } = await access.supabase
    .from("collections")
    .update({ status: nextStatus })
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error) {
    return mapDatabaseError("collection status", error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminCatalog(access.locale, "collections");
  return { ok: true };
}

export async function deleteCollectionAction(
  localeValue: string,
  collectionId: string,
): Promise<CatalogActionResult> {
  const id = z.string().uuid().safeParse(collectionId);
  if (!id.success) {
    return { ok: false, code: "invalid" };
  }
  const access = await getCatalogAccess(localeValue);
  if (!access.ok) {
    return access;
  }
  const { data: assignments, error: assignmentError } = await access.supabase
    .from("collection_products")
    .select("product_id")
    .eq("collection_id", id.data)
    .limit(1);
  if (assignmentError) {
    console.error("Admin collection assignment check failed", assignmentError);
    return { ok: false, code: "unavailable" };
  }
  if ((assignments?.length ?? 0) > 0) {
    return { ok: false, code: "referenced" };
  }

  const { data, error } = await access.supabase
    .from("collections")
    .delete()
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error) {
    return mapDatabaseError("collection delete", error);
  }
  if (!data) {
    return { ok: false, code: "missing" };
  }
  revalidateAdminCatalog(access.locale, "collections");
  return { ok: true };
}
