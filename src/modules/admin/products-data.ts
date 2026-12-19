import "server-only";

import { z } from "zod";
import type { AdminSupabaseClient } from "@/lib/auth/admin";
import {
  adminCategorySchema,
  adminCollectionSchema,
} from "@/modules/admin/catalog-contract";
import {
  adminInventoryItemSchema,
  adminProductSchema,
  adminProductVariantSchema,
  productSalesControlsSchema,
  productListQuerySchema,
  type AdminInventoryItem,
  type AdminProduct,
  type AdminProductVariant,
  type ComplianceStatus,
  type ProductDetails,
} from "@/modules/admin/product-contract";
import { productDetailsSchema } from "@/modules/catalog/product-details";
import { loadMediaAssetsByIds } from "@/modules/admin/media-data";
import type { MediaAsset } from "@/modules/admin/media-contract";

export const ADMIN_PRODUCT_PAGE_SIZE = 30;

const productCategorySchema = z.object({
  product_id: z.string().uuid(),
  category_id: z.string().uuid(),
  is_primary: z.boolean(),
});

const collectionAssignmentSchema = z.object({
  product_id: z.string().uuid(),
  collection_id: z.string().uuid(),
});

const productMediaSchema = z.object({
  product_id: z.string().uuid(),
  media_asset_id: z.string().uuid(),
  sort_order: z.number().int().safe().nonnegative(),
  is_primary: z.boolean(),
});

const fragranceSettingSchema = z.object({
  fragrance_sales_enabled: z.boolean(),
});

const productOptionSchema = z.object({
  id: z.string().uuid(),
  name_ar: z.string().min(1),
  name_en: z.string().min(1),
  status: z.enum(["draft", "published", "archived"]),
});

export type AdminProductSummary = AdminProduct & {
  isPurchasable: boolean;
  complianceStatus: ComplianceStatus;
};

export type AdminProductListResult =
  | Readonly<{
      status: "ready";
      items: AdminProductSummary[];
      categories: z.infer<typeof productOptionSchema>[];
      hasMore: boolean;
    }>
  | Readonly<{ status: "error" }>;

export type ProductEditorData = Readonly<{
  product: AdminProduct;
  details: ProductDetails;
  variants: AdminProductVariant[];
  inventory: AdminInventoryItem[];
  categoryIds: string[];
  primaryCategoryId: string | null;
  collectionIds: string[];
  gallery: Array<{
    mediaAssetId: string;
    sortOrder: number;
    isPrimary: boolean;
    asset: MediaAsset;
  }>;
  categories: Array<{
    id: string;
    name_ar: string;
    name_en: string;
    status: "draft" | "published" | "archived";
  }>;
  collections: Array<{
    id: string;
    name_ar: string;
    name_en: string;
    status: "draft" | "published" | "archived";
  }>;
  isPurchasable: boolean;
  complianceStatus: ComplianceStatus;
  fragranceSalesEnabled: boolean;
}>;

export type ProductEditorLoadResult =
  | Readonly<{ status: "ready"; data: ProductEditorData }>
  | Readonly<{ status: "missing" | "error" }>;

function logInvalid(resource: string, error: z.ZodError) {
  console.error(`Admin ${resource} response validation failed`, error);
}

export async function loadAdminProductList(
  supabase: AdminSupabaseClient,
  input: unknown,
): Promise<AdminProductListResult> {
  const parsedQuery = productListQuerySchema.safeParse(input);
  if (!parsedQuery.success) {
    logInvalid("product filter", parsedQuery.error);
    return { status: "error" };
  }
  const query = parsedQuery.data;

  const categoryResult = await supabase
    .from("categories")
    .select("id, name_ar, name_en, status")
    .order("sort_order", { ascending: true })
    .order("name_en", { ascending: true });
  if (categoryResult.error) {
    console.error("Admin product category options query failed", categoryResult.error);
    return { status: "error" };
  }
  const categories = productOptionSchema.array().safeParse(categoryResult.data);
  if (!categories.success) {
    logInvalid("product category options", categories.error);
    return { status: "error" };
  }

  let categoryProductIds: string[] | null = null;
  if (query.categoryId) {
    const categoryProductsResult = await supabase
      .from("product_categories")
      .select("product_id")
      .eq("category_id", query.categoryId);
    if (categoryProductsResult.error) {
      console.error("Admin product category filter query failed", categoryProductsResult.error);
      return { status: "error" };
    }
    const categoryProducts = z
      .array(z.object({ product_id: z.string().uuid() }))
      .safeParse(categoryProductsResult.data);
    if (!categoryProducts.success) {
      logInvalid("product category filter", categoryProducts.error);
      return { status: "error" };
    }
    categoryProductIds = categoryProducts.data.map((item) => item.product_id);
    if (categoryProductIds.length === 0) {
      return { status: "ready", items: [], categories: categories.data, hasMore: false };
    }
  }

  const offset = query.page * ADMIN_PRODUCT_PAGE_SIZE;
  let request = supabase
    .from("products")
    .select(
      "id, slug, product_type, name_ar, name_en, description_ar, description_en, product_details, status, created_at, updated_at",
      { count: "exact" },
    )
    .order("updated_at", { ascending: false });

  if (query.query) {
    const escaped = query.query.replace(/[_\\]/g, "\\$&");
    const pattern = `%${escaped}%`;
    request = request.or(
      `slug.ilike.${pattern},name_ar.ilike.${pattern},name_en.ilike.${pattern}`,
    );
  }
  if (query.productType) {
    request = request.eq("product_type", query.productType);
  }
  if (query.status) {
    request = request.eq("status", query.status);
  }
  if (categoryProductIds) {
    request = request.in("id", categoryProductIds);
  }

  const { data, error, count } = await request.range(
    offset,
    offset + ADMIN_PRODUCT_PAGE_SIZE - 1,
  );
  if (error) {
    console.error("Admin products list query failed", error);
    return { status: "error" };
  }
  const products = adminProductSchema.array().safeParse(data);
  if (!products.success) {
    logInvalid("products list", products.error);
    return { status: "error" };
  }

  const productIds = products.data.map((product) => product.id);
  let controls: Array<z.infer<typeof productSalesControlsSchema>> = [];
  if (productIds.length > 0) {
    const controlsResult = await supabase
      .from("product_sales_controls")
      .select("product_id, is_purchasable, compliance_status")
      .in("product_id", productIds);
    if (controlsResult.error) {
      console.error("Admin product sales controls query failed", controlsResult.error);
      return { status: "error" };
    }
    const parsedControls = productSalesControlsSchema
      .array()
      .safeParse(controlsResult.data);
    if (!parsedControls.success) {
      logInvalid("product sales controls", parsedControls.error);
      return { status: "error" };
    }
    controls = parsedControls.data;
  }

  const controlsByProductId = new Map(
    controls.map((control) => [control.product_id, control]),
  );
  const items: AdminProductSummary[] = [];
  for (const product of products.data) {
    const control = controlsByProductId.get(product.id);
    if (!control) {
      console.error("Admin product is missing sales controls", product.id);
      return { status: "error" };
    }
    items.push({
      ...product,
      isPurchasable: control.is_purchasable,
      complianceStatus: control.compliance_status,
    });
  }

  return {
    status: "ready",
    items,
    categories: categories.data,
    hasMore: count !== null && offset + items.length < count,
  };
}

export async function loadProductEditorData(
  supabase: AdminSupabaseClient,
  productId: string,
): Promise<ProductEditorLoadResult> {
  const id = z.string().uuid().safeParse(productId);
  if (!id.success) {
    return { status: "missing" };
  }
  const productResult = await supabase
    .from("products")
    .select(
      "id, slug, product_type, name_ar, name_en, description_ar, description_en, product_details, status, created_at, updated_at",
    )
    .eq("id", id.data)
    .maybeSingle();
  if (productResult.error) {
    console.error("Admin product query failed", productResult.error);
    return { status: "error" };
  }
  if (!productResult.data) {
    return { status: "missing" };
  }
  const parsedProduct = adminProductSchema.safeParse(productResult.data);
  if (!parsedProduct.success) {
    logInvalid("product", parsedProduct.error);
    return { status: "error" };
  }
  const product = parsedProduct.data;
  const details = productDetailsSchema.safeParse(product.product_details);
  if (!details.success || details.data.kind !== product.product_type) {
    if (!details.success) {
      logInvalid("product details", details.error);
    } else {
      console.error("Admin product details kind does not match product type", product.id);
    }
    return { status: "error" };
  }

  const [
    controlsResult,
    variantsResult,
    categoryLinksResult,
    collectionLinksResult,
    mediaResult,
    categoriesResult,
    collectionsResult,
    settingsResult,
  ] = await Promise.all([
    supabase
      .from("product_sales_controls")
      .select("product_id, is_purchasable, compliance_status")
      .eq("product_id", product.id)
      .maybeSingle(),
    supabase
      .from("product_variants")
      .select("id, product_id, sku, size_label, volume_ml, price_piasters, attributes, is_active, is_available")
      .eq("product_id", product.id)
      .order("sku", { ascending: true }),
    supabase
      .from("product_categories")
      .select("product_id, category_id, is_primary")
      .eq("product_id", product.id),
    supabase
      .from("collection_products")
      .select("product_id, collection_id")
      .eq("product_id", product.id),
    supabase
      .from("product_media")
      .select("product_id, media_asset_id, sort_order, is_primary")
      .eq("product_id", product.id)
      .order("sort_order", { ascending: true }),
    supabase
      .from("categories")
      .select("id, name_ar, name_en, status")
      .order("sort_order", { ascending: true }),
    supabase
      .from("collections")
      .select("id, name_ar, name_en, status")
      .order("sort_order", { ascending: true }),
    supabase
      .from("site_settings")
      .select("fragrance_sales_enabled")
      .eq("id", 1)
      .maybeSingle(),
  ]);
  const results = [
    controlsResult,
    variantsResult,
    categoryLinksResult,
    collectionLinksResult,
    mediaResult,
    categoriesResult,
    collectionsResult,
    settingsResult,
  ];
  const failedQuery = results.find((result) => result.error);
  if (failedQuery?.error) {
    console.error("Admin product editor data query failed", failedQuery.error);
    return { status: "error" };
  }

  const controls = productSalesControlsSchema.safeParse(controlsResult.data);
  const variants = adminProductVariantSchema.array().safeParse(variantsResult.data);
  const categoryLinks = productCategorySchema.array().safeParse(categoryLinksResult.data);
  const collectionLinks = collectionAssignmentSchema.array().safeParse(collectionLinksResult.data);
  const media = productMediaSchema.array().safeParse(mediaResult.data);
  const categories = adminCategorySchema.array().safeParse(categoriesResult.data);
  const collections = adminCollectionSchema.array().safeParse(collectionsResult.data);
  const settings = settingsResult.data
    ? fragranceSettingSchema.safeParse(settingsResult.data)
    : { success: true as const, data: { fragrance_sales_enabled: false } };

  if (
    !controls.success ||
    !variants.success ||
    !categoryLinks.success ||
    !collectionLinks.success ||
    !media.success ||
    !categories.success ||
    !collections.success ||
    !settings.success
  ) {
    if (!controls.success) logInvalid("product sales controls", controls.error);
    if (!variants.success) logInvalid("product variants", variants.error);
    if (!categoryLinks.success) logInvalid("product categories", categoryLinks.error);
    if (!collectionLinks.success) logInvalid("product collections", collectionLinks.error);
    if (!media.success) logInvalid("product media", media.error);
    if (!categories.success) logInvalid("product categories", categories.error);
    if (!collections.success) logInvalid("product collections", collections.error);
    if (!settings.success) logInvalid("fragrance sales setting", settings.error);
    return { status: "error" };
  }

  const variantIds = variants.data.map((variant) => variant.id);
  let inventory: AdminInventoryItem[] = [];
  if (variantIds.length > 0) {
    const inventoryResult = await supabase
      .from("inventory_items")
      .select("variant_id, on_hand, reserved")
      .in("variant_id", variantIds);
    if (inventoryResult.error) {
      console.error("Admin product inventory query failed", inventoryResult.error);
      return { status: "error" };
    }
    const parsedInventory = adminInventoryItemSchema
      .array()
      .safeParse(inventoryResult.data);
    if (!parsedInventory.success) {
      logInvalid("product inventory", parsedInventory.error);
      return { status: "error" };
    }
    inventory = parsedInventory.data;
  }

  const parsedMedia = media.data;
  const mediaAssets = await loadMediaAssetsByIds(
    supabase,
    parsedMedia.map((item) => item.media_asset_id),
  );
  if (!mediaAssets) {
    return { status: "error" };
  }
  const gallery: ProductEditorData["gallery"] = [];
  for (const item of parsedMedia) {
    const asset = mediaAssets.get(item.media_asset_id);
    if (!asset) {
      console.error("Admin product gallery media asset is missing", item.media_asset_id);
      return { status: "error" };
    }
    gallery.push({
      mediaAssetId: item.media_asset_id,
      sortOrder: item.sort_order,
      isPrimary: item.is_primary,
      asset,
    });
  }

  return {
    status: "ready",
    data: {
      product,
      details: details.data,
      variants: variants.data,
      inventory,
      categoryIds: categoryLinks.data.map((link) => link.category_id),
      primaryCategoryId:
        categoryLinks.data.find((link) => link.is_primary)?.category_id ?? null,
      collectionIds: collectionLinks.data.map((link) => link.collection_id),
      gallery,
      categories: categories.data.map((category) => ({
        id: category.id,
        name_ar: category.name_ar,
        name_en: category.name_en,
        status: category.status,
      })),
      collections: collections.data.map((collection) => ({
        id: collection.id,
        name_ar: collection.name_ar,
        name_en: collection.name_en,
        status: collection.status,
      })),
      isPurchasable: controls.data.is_purchasable,
      complianceStatus: controls.data.compliance_status,
      fragranceSalesEnabled: settings.data.fragrance_sales_enabled,
    },
  };
}

export function isFragranceSalesLocked(fragranceSalesEnabled: boolean) {
  return process.env.HARD_LOCK_FRAGRANCE_SALES === "true" || !fragranceSalesEnabled;
}

export function inventoryForVariant(
  inventory: readonly AdminInventoryItem[],
  variantId: string,
) {
  return inventory.find((item) => item.variant_id === variantId) ?? null;
}

