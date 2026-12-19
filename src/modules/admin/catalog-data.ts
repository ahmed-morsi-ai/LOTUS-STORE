import "server-only";

import type { AdminSupabaseClient } from "@/lib/auth/admin";
import {
  adminCategorySchema,
  adminCollectionSchema,
  type AdminCategory,
  type AdminCollection,
} from "@/modules/admin/catalog-contract";
import { loadMediaAssetsByIds } from "@/modules/admin/media-data";
import type { MediaAsset } from "@/modules/admin/media-contract";

export type AdminCategoryView = AdminCategory & {
  image: MediaAsset | null;
};

export type AdminCollectionView = AdminCollection & {
  image: MediaAsset | null;
};

export type AdminCategoryLoadResult =
  | Readonly<{ status: "ready"; items: AdminCategoryView[] }>
  | Readonly<{ status: "error" }>;

export type AdminCollectionLoadResult =
  | Readonly<{ status: "ready"; items: AdminCollectionView[] }>
  | Readonly<{ status: "error" }>;

export async function loadAdminCategories(
  supabase: AdminSupabaseClient,
): Promise<AdminCategoryLoadResult> {
  const { data, error } = await supabase
    .from("categories")
    .select(
      "id, parent_category_id, slug, name_ar, name_en, description_ar, description_en, image_asset_id, status, sort_order",
    )
    .order("sort_order", { ascending: true })
    .order("name_en", { ascending: true });

  if (error) {
    console.error("Admin categories query failed", error);
    return { status: "error" };
  }
  const parsed = adminCategorySchema.array().safeParse(data);
  if (!parsed.success) {
    console.error("Admin categories response validation failed", parsed.error);
    return { status: "error" };
  }

  const images = await loadMediaAssetsByIds(
    supabase,
    parsed.data.flatMap((category) =>
      category.image_asset_id ? [category.image_asset_id] : [],
    ),
  );
  if (!images) {
    return { status: "error" };
  }
  return { status: "ready", items: parsed.data.map((category) => ({
    ...category,
    image: category.image_asset_id
      ? images.get(category.image_asset_id) ?? null
      : null,
  })) };
}

export async function loadAdminCollections(
  supabase: AdminSupabaseClient,
): Promise<AdminCollectionLoadResult> {
  const { data, error } = await supabase
    .from("collections")
    .select(
      "id, slug, name_ar, name_en, description_ar, description_en, image_asset_id, status, sort_order",
    )
    .order("sort_order", { ascending: true })
    .order("name_en", { ascending: true });

  if (error) {
    console.error("Admin collections query failed", error);
    return { status: "error" };
  }
  const parsed = adminCollectionSchema.array().safeParse(data);
  if (!parsed.success) {
    console.error("Admin collections response validation failed", parsed.error);
    return { status: "error" };
  }

  const images = await loadMediaAssetsByIds(
    supabase,
    parsed.data.flatMap((collection) =>
      collection.image_asset_id ? [collection.image_asset_id] : [],
    ),
  );
  if (!images) {
    return { status: "error" };
  }
  return { status: "ready", items: parsed.data.map((collection) => ({
    ...collection,
    image: collection.image_asset_id
      ? images.get(collection.image_asset_id) ?? null
      : null,
  })) };
}
