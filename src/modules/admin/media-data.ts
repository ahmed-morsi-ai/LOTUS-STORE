import "server-only";

import { publicHttpUrlSchema } from "@/lib/validation/urls";
import type { AdminSupabaseClient } from "@/lib/auth/admin";
import {
  mediaAssetSchema,
  mediaAssetViewSchema,
  mediaLibraryQuerySchema,
  MEDIA_PAGE_SIZE,
  type MediaAsset,
  type MediaLibraryQuery,
} from "@/modules/admin/media-contract";

export const MEDIA_BUCKET = "lotus-storefront-media";

export type MediaLibraryResult =
  | Readonly<{ status: "ready"; assets: MediaAsset[]; hasMore: boolean }>
  | Readonly<{ status: "error" }>;

export async function listMediaAssets(
  supabase: AdminSupabaseClient,
  input: MediaLibraryQuery,
): Promise<MediaLibraryResult> {
  const query = mediaLibraryQuerySchema.parse(input);
  let request = supabase
    .from("media_assets")
    .select(
      "id, storage_path, original_name, mime_type, file_size_bytes, alt_ar, alt_en, created_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false });

  if (query.mimeType) {
    request = request.eq("mime_type", query.mimeType);
  }
  if (query.query) {
    const escapedQuery = query.query.replace(/[_\\]/g, "\\$&");
    const pattern = `%${escapedQuery}%`;
    request = request.or(
      `original_name.ilike.${pattern},alt_ar.ilike.${pattern},alt_en.ilike.${pattern}`,
    );
  }

  const { data, error } = await request.range(
    query.page * MEDIA_PAGE_SIZE,
    query.page * MEDIA_PAGE_SIZE + MEDIA_PAGE_SIZE,
  );
  if (error) {
    console.error("Admin media library query failed", error);
    return { status: "error" };
  }

  const parsed = mediaAssetSchema.array().safeParse(data);
  if (!parsed.success) {
    console.error("Admin media library response validation failed", parsed.error);
    return { status: "error" };
  }

  const assets: MediaAsset[] = [];
  for (const asset of parsed.data.slice(0, MEDIA_PAGE_SIZE)) {
    const { data: publicUrl } = supabase.storage
      .from(MEDIA_BUCKET)
      .getPublicUrl(asset.storage_path);
    const parsedUrl = publicHttpUrlSchema.safeParse(publicUrl.publicUrl);
    if (!parsedUrl.success) {
      console.error("Admin media public URL validation failed", parsedUrl.error);
      return { status: "error" };
    }
    assets.push({
      ...mediaAssetViewSchema.parse(asset),
      publicUrl: parsedUrl.data,
    });
  }

  return {
    status: "ready",
    assets,
    hasMore: parsed.data.length > MEDIA_PAGE_SIZE,
  };
}

export async function loadMediaAssetsByIds(
  supabase: AdminSupabaseClient,
  assetIds: readonly string[],
): Promise<Map<string, MediaAsset> | null> {
  const uniqueIds = [...new Set(assetIds)];
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const { data, error } = await supabase
    .from("media_assets")
    .select(
      "id, storage_path, original_name, mime_type, file_size_bytes, alt_ar, alt_en, created_at",
    )
    .in("id", uniqueIds);
  if (error) {
    console.error("Admin media reference query failed", error);
    return null;
  }

  const parsed = mediaAssetSchema.array().safeParse(data);
  if (!parsed.success) {
    console.error("Admin media reference response validation failed", parsed.error);
    return null;
  }

  const result = new Map<string, MediaAsset>();
  for (const asset of parsed.data) {
    const { data: publicUrl } = supabase.storage
      .from(MEDIA_BUCKET)
      .getPublicUrl(asset.storage_path);
    const parsedUrl = publicHttpUrlSchema.safeParse(publicUrl.publicUrl);
    if (!parsedUrl.success) {
      console.error("Admin media public URL validation failed", parsedUrl.error);
      return null;
    }
    result.set(asset.id, {
      ...mediaAssetViewSchema.parse(asset),
      publicUrl: parsedUrl.data,
    });
  }
  return result;
}
