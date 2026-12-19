import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { resolveProductPurchaseGate } from "@/lib/fragrance-gate";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { loadPublicMediaAssets } from "@/modules/media/public-assets";
import {
  getStorefrontShell,
  throwOnQueryError,
  type StorefrontLocale,
} from "@/modules/cms/storefront-shell";
import { parseProductDetails } from "@/modules/catalog/product-details";

const publicProductSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  department: z.enum(["fashion", "fragrance"]),
  name_ar: z.string().min(1),
  name_en: z.string().min(1),
  description_ar: z.string().nullable(),
  description_en: z.string().nullable(),
  can_purchase: z.boolean(),
  created_at: z.string().datetime({ offset: true }),
});

const categorySchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name_ar: z.string().min(1),
  name_en: z.string().min(1),
  description_ar: z.string().nullable(),
  description_en: z.string().nullable(),
  image_asset_id: z.string().uuid().nullable(),
});

const collectionSchema = categorySchema;

const categoryProductSchema = z.object({
  product_id: z.string().uuid(),
});

const collectionProductSchema = z.object({
  product_id: z.string().uuid(),
});

const variantSchema = z.object({
  id: z.string().uuid(),
  sku: z.string().min(1),
  size_label: z.string().trim().min(1).max(80).nullable(),
  volume_ml: z.number().positive().nullable(),
  price_piasters: z.number().int().safe().nonnegative(),
  attributes: z.record(z.string(), z.unknown()),
});

const productMediaSchema = z.object({
  product_id: z.string().uuid(),
  media_asset_id: z.string().uuid(),
  is_primary: z.boolean(),
  sort_order: z.number().int(),
});

const colorSchema = z.string().trim().min(1).max(120);

export type StorefrontProductCard = {
  id: string;
  slug: string;
  department: "fashion" | "fragrance";
  name: string;
  description: string | null;
  image: { url: string; alt: string } | null;
  priceFromPiasters: number | null;
  preview: boolean;
};

export type CatalogListingData = {
  title: string | null;
  description: string | null;
  image: { url: string; alt: string } | null;
  products: StorefrontProductCard[];
};

export type ProductPageData = {
  product: {
    id: string;
    slug: string;
    department: "fashion" | "fragrance";
    name: string;
    description: string | null;
    details: ReturnType<typeof parseProductDetails>;
    canPurchase: boolean;
    fragranceLocked: boolean;
    showPrices: boolean;
  };
  variants: Array<{
    id: string;
    sizeLabel: string | null;
    volumeMl: number | null;
    color: string | null;
    pricePiasters: number | null;
    inStock: boolean | null;
  }>;
  gallery: Array<{ url: string; alt: string }>;
};

function localize(arabic: string, english: string, locale: StorefrontLocale) {
  return locale === "ar" ? arabic : english;
}

export async function loadProductCards(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rawProducts: unknown,
  locale: StorefrontLocale,
  showPrices: boolean,
  order?: string[],
) {
  const products = z.array(publicProductSchema).parse(rawProducts);
  if (products.length === 0) {
    return [];
  }

  const productIds = products.map((product) => product.id);
  const [mediaResult, priceResult] = await Promise.all([
    supabase
      .from("product_media")
      .select("product_id, media_asset_id, is_primary, sort_order")
      .in("product_id", productIds)
      .order("is_primary", { ascending: false })
      .order("sort_order", { ascending: true }),
    showPrices
      ? supabase
          .from("product_variants")
          .select("product_id, price_piasters")
          .in("product_id", productIds)
          .eq("is_active", true)
          .order("price_piasters", { ascending: true })
      : Promise.resolve(null),
  ]);

  throwOnQueryError("catalog product media", mediaResult.error);
  if (priceResult) {
    throwOnQueryError("catalog product prices", priceResult.error);
  }

  const productMedia = z
    .array(productMediaSchema)
    .parse(mediaResult.data ?? []);
  const priceRows = z
    .array(
      z.object({
        product_id: z.string().uuid(),
        price_piasters: z.number().int().safe().nonnegative(),
      }),
    )
    .parse(priceResult?.data ?? []);
  const mediaAssets = await loadPublicMediaAssets(
    supabase,
    productMedia.map((item) => item.media_asset_id),
    locale,
  );
  const imageByProductId = new Map<string, string>();

  for (const media of productMedia) {
    if (!imageByProductId.has(media.product_id)) {
      imageByProductId.set(media.product_id, media.media_asset_id);
    }
  }

  const minimumPriceByProductId = new Map<string, number>();
  for (const row of priceRows) {
    if (!minimumPriceByProductId.has(row.product_id)) {
      minimumPriceByProductId.set(row.product_id, row.price_piasters);
    }
  }

  const cards = products.map((product) => {
    const { canPurchase, fragranceLocked } = resolveProductPurchaseGate(
      product.department,
      product.can_purchase,
    );
    const mediaAssetId = imageByProductId.get(product.id);
    const priceFromPiasters = minimumPriceByProductId.get(product.id);

    return {
      id: product.id,
      slug: product.slug,
      department: product.department,
      name: localize(product.name_ar, product.name_en, locale),
      description:
        localize(
          product.description_ar ?? "",
          product.description_en ?? "",
          locale,
        ).trim() || null,
      image: mediaAssetId ? mediaAssets.get(mediaAssetId) ?? null : null,
      priceFromPiasters:
        showPrices && canPurchase && priceFromPiasters !== undefined
          ? priceFromPiasters
          : null,
      preview: fragranceLocked,
    } satisfies StorefrontProductCard;
  });

  if (!order) {
    return cards;
  }

  const cardById = new Map(cards.map((card) => [card.id, card]));
  return order
    .map((productId) => cardById.get(productId))
    .filter((card): card is StorefrontProductCard => card !== undefined);
}

export async function queryProductsByIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  productIds: string[],
) {
  const uniqueIds = [...new Set(productIds)];
  if (uniqueIds.length === 0) {
    return [];
  }

  const result = await supabase
    .from("storefront_products")
    .select(
      "id, slug, department, name_ar, name_en, description_ar, description_en, can_purchase, created_at",
    )
    .in("id", uniqueIds);

  throwOnQueryError("catalog products", result.error);
  return result.data ?? [];
}

export async function getProductCardsByIds(
  requestedLocale: string,
  productIds: string[],
): Promise<StorefrontProductCard[]> {
  const locale = z.enum(["ar", "en"]).parse(requestedLocale);
  const [supabase, shell] = await Promise.all([
    createClient(),
    getStorefrontShell(locale),
  ]);
  const products = await queryProductsByIds(supabase, productIds);

  return loadProductCards(
    supabase,
    products,
    locale,
    shell.site?.showPrices ?? false,
    productIds,
  );
}

export const getShopListing = cache(
  async (requestedLocale: string): Promise<CatalogListingData> => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const [supabase, shell] = await Promise.all([
      createClient(),
      getStorefrontShell(locale),
    ]);
    const productsResult = await supabase
      .from("storefront_products")
      .select(
        "id, slug, department, name_ar, name_en, description_ar, description_en, can_purchase, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(24);

    throwOnQueryError("shop products", productsResult.error);
    const products = z
      .array(publicProductSchema)
      .parse(productsResult.data ?? []);

    return {
      title: null,
      description: null,
      image: null,
      products: await loadProductCards(
        supabase,
        products,
        locale,
        shell.site?.showPrices ?? false,
      ),
    };
  },
);

export const searchCatalog = cache(
  async (
    requestedLocale: string,
    query: string,
  ): Promise<StorefrontProductCard[]> => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const normalizedQuery = z.string().trim().min(2).max(80).parse(query);
    const [supabase, shell] = await Promise.all([
      createClient(),
      getStorefrontShell(locale),
    ]);
    const escapedQuery = normalizedQuery.replace(/[\\%_]/g, "\\$&");
    const pattern = `%${escapedQuery}%`;
    const columns = ["name_ar", "name_en", "slug"] as const;
    const results = await Promise.all(
      columns.map((column) =>
        supabase
          .from("storefront_products")
          .select(
            "id, slug, department, name_ar, name_en, description_ar, description_en, can_purchase, created_at",
          )
          .ilike(column, pattern)
          .order("created_at", { ascending: false })
          .limit(24),
      ),
    );

    for (const result of results) {
      throwOnQueryError("catalog search", result.error);
    }

    const productsById = new Map(
      results
        .flatMap((result) => result.data ?? [])
        .map((product) => {
          const parsed = publicProductSchema.parse(product);
          return [parsed.id, parsed] as const;
        }),
    );
    const products = [...productsById.values()].slice(0, 24);

    return loadProductCards(
      supabase,
      products,
      locale,
      shell.site?.showPrices ?? false,
    );
  },
);

async function getListingByRelation(
  locale: StorefrontLocale,
  slug: string,
  kind: "category" | "collection",
): Promise<CatalogListingData | null> {
  const [supabase, shell] = await Promise.all([
    createClient(),
    getStorefrontShell(locale),
  ]);

  if (kind === "category") {
    const result = await supabase
      .from("categories")
      .select(
        "id, slug, name_ar, name_en, description_ar, description_en, image_asset_id",
      )
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();

    throwOnQueryError("catalog category", result.error);
    if (!result.data) {
      return null;
    }

    const category = categorySchema.parse(result.data);
    const productLinksResult = await supabase
      .from("product_categories")
      .select("product_id")
      .eq("category_id", category.id)
      .order("product_id", { ascending: true })
      .limit(100);

    throwOnQueryError("category products", productLinksResult.error);
    const productLinks = z
      .array(categoryProductSchema)
      .parse(productLinksResult.data ?? []);
    const productIds = productLinks.map((item) => item.product_id);
    const productRows = await queryProductsByIds(supabase, productIds);
    const categoryImage = category.image_asset_id
      ? await loadPublicMediaAssets(
          supabase,
          [category.image_asset_id],
          locale,
        )
      : null;

    return {
      title: localize(category.name_ar, category.name_en, locale),
      description: localize(
        category.description_ar ?? "",
        category.description_en ?? "",
        locale,
      ).trim() || null,
      image: category.image_asset_id
        ? categoryImage?.get(category.image_asset_id) ?? null
        : null,
      products: await loadProductCards(
        supabase,
        productRows,
        locale,
        shell.site?.showPrices ?? false,
        productIds,
      ),
    };
  }

  const result = await supabase
    .from("collections")
    .select(
      "id, slug, name_ar, name_en, description_ar, description_en, image_asset_id",
    )
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  throwOnQueryError("catalog collection", result.error);
  if (!result.data) {
    return null;
  }

  const collection = collectionSchema.parse(result.data);
  const productLinksResult = await supabase
    .from("collection_products")
    .select("product_id")
    .eq("collection_id", collection.id)
    .order("sort_order", { ascending: true })
    .limit(100);

  throwOnQueryError("collection products", productLinksResult.error);
  const productLinks = z
    .array(collectionProductSchema)
    .parse(productLinksResult.data ?? []);
  const productIds = productLinks.map((item) => item.product_id);
  const productRows = await queryProductsByIds(supabase, productIds);
  const collectionImage = collection.image_asset_id
    ? await loadPublicMediaAssets(
        supabase,
        [collection.image_asset_id],
        locale,
      )
    : null;

  return {
    title: localize(collection.name_ar, collection.name_en, locale),
    description: localize(
      collection.description_ar ?? "",
      collection.description_en ?? "",
      locale,
    ).trim() || null,
    image: collection.image_asset_id
      ? collectionImage?.get(collection.image_asset_id) ?? null
      : null,
    products: await loadProductCards(
      supabase,
      productRows,
      locale,
      shell.site?.showPrices ?? false,
      productIds,
    ),
  };
}

export const getCategoryListing = cache(
  async (requestedLocale: string, slug: string) => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const safeSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).parse(slug);
    return getListingByRelation(locale, safeSlug, "category");
  },
);

export const getCollectionListing = cache(
  async (requestedLocale: string, slug: string) => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const safeSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).parse(slug);
    return getListingByRelation(locale, safeSlug, "collection");
  },
);

export const getProductPage = cache(
  async (requestedLocale: string, slug: string): Promise<ProductPageData | null> => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const safeSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).parse(slug);
    const [supabase, shell] = await Promise.all([
      createClient(),
      getStorefrontShell(locale),
    ]);
    const productResult = await supabase
      .from("storefront_products")
      .select(
        "id, slug, department, name_ar, name_en, description_ar, description_en, product_details, can_purchase, created_at",
      )
      .eq("slug", safeSlug)
      .maybeSingle();

    throwOnQueryError("product detail", productResult.error);
    if (!productResult.data) {
      return null;
    }

    const product = publicProductSchema
      .extend({ product_details: z.unknown() })
      .parse(productResult.data);
    const variantsResult = await supabase
      .from("product_variants")
      .select("id, sku, size_label, volume_ml, price_piasters, attributes")
      .eq("product_id", product.id)
      .eq("is_active", true)
      .order("sku", { ascending: true });

    throwOnQueryError("product variants", variantsResult.error);
    const variants = z.array(variantSchema).parse(variantsResult.data ?? []);
    const inventoryByVariantId = new Map<string, number>();
    const service = getServiceRoleClient();
    if (service.configured && variants.length > 0) {
      const inventoryResult = await service.client
        .from("inventory_items")
        .select("variant_id, on_hand, reserved")
        .in(
          "variant_id",
          variants.map((variant) => variant.id),
        );

      if (inventoryResult.error) {
        console.error(
          "Unable to load product availability",
          inventoryResult.error,
        );
        throw new Error("Unable to load product availability");
      }

      const inventoryRows = z
        .array(
          z.object({
            variant_id: z.string().uuid(),
            on_hand: z.number().int().nonnegative(),
            reserved: z.number().int().nonnegative(),
          }),
        )
        .safeParse(inventoryResult.data ?? []);
      if (!inventoryRows.success) {
        console.error(
          "Invalid product availability response",
          inventoryRows.error,
        );
        throw new Error("Unable to load product availability");
      }

      for (const row of inventoryRows.data) {
        inventoryByVariantId.set(
          row.variant_id,
          Math.max(0, row.on_hand - row.reserved),
        );
      }
    }
    const mediaResult = await supabase
      .from("product_media")
      .select("product_id, media_asset_id, is_primary, sort_order")
      .eq("product_id", product.id)
      .order("is_primary", { ascending: false })
      .order("sort_order", { ascending: true });

    throwOnQueryError("product gallery", mediaResult.error);
    const productMedia = z
      .array(productMediaSchema)
      .parse(mediaResult.data ?? []);
    const mediaAssets = await loadPublicMediaAssets(
      supabase,
      productMedia.map((item) => item.media_asset_id),
      locale,
    );
    const details = parseProductDetails(
      product.id,
      product.department,
      product.product_details,
    );
    const variantSizes = new Set(
      variants.flatMap((variant) =>
        variant.size_label ? [variant.size_label] : [],
      ),
    );
    const productDetails =
      details?.kind === "fashion" && details.measurements_cm
        ? {
            ...details,
            measurements_cm: details.measurements_cm.filter((measurement) => {
              const matchesVariant = variantSizes.has(measurement.size);
              if (!matchesVariant) {
                console.error(
                  `Ignoring measurements for unmatched size "${measurement.size}" on product ${product.id}`,
                );
              }
              return matchesVariant;
            }),
          }
        : details;
    const { canPurchase, fragranceLocked } = resolveProductPurchaseGate(
      product.department,
      product.can_purchase,
    );
    const showPrices = (shell.site?.showPrices ?? false) && canPurchase;

    return {
      product: {
        id: product.id,
        slug: product.slug,
        department: product.department,
        name: localize(product.name_ar, product.name_en, locale),
        description:
          localize(
            product.description_ar ?? "",
            product.description_en ?? "",
            locale,
          ).trim() || null,
        details: productDetails,
        canPurchase,
        fragranceLocked,
        showPrices,
      },
      variants: variants.map((variant) => {
        const colorField = locale === "ar" ? "color_ar" : "color_en";
        const colorResult = colorSchema.safeParse(
          variant.attributes[colorField],
        );

        return {
          id: variant.id,
          sizeLabel: variant.size_label,
          volumeMl: variant.volume_ml,
          color: colorResult.success ? colorResult.data : null,
          pricePiasters: showPrices ? variant.price_piasters : null,
          inStock: service.configured
            ? (inventoryByVariantId.get(variant.id) ?? 0) > 0
            : null,
        };
      }),
      gallery: productMedia.flatMap((item) => {
        const image = mediaAssets.get(item.media_asset_id);
        return image ? [image] : [];
      }),
    };
  },
);
