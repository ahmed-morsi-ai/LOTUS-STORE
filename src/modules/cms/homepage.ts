import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { resolveProductPurchaseGate } from "@/lib/fragrance-gate";
import { safeCmsHrefSchema } from "@/lib/validation/urls";
import { loadPublicMediaAssets } from "@/modules/media/public-assets";
import {
  getStorefrontShell,
  throwOnQueryError,
  type StorefrontLocale,
} from "@/modules/cms/storefront-shell";

const sectionSchema = z.object({
  id: z.string().uuid(),
  section_type: z.enum([
    "hero",
    "editorial",
    "category_feature",
    "product_rail",
    "story",
    "trust",
    "custom",
  ]),
  title_ar: z.string().nullable(),
  title_en: z.string().nullable(),
});

export const cmsBlockSchema = z.object({
  id: z.string().uuid(),
  block_type: z.enum([
    "heading",
    "text",
    "image",
    "cta",
    "product_grid",
    "spacer",
  ]),
  content: z.record(z.string(), z.unknown()),
  media_asset_id: z.string().uuid().nullable(),
  collection_id: z.string().uuid().nullable(),
  product_id: z.string().uuid().nullable(),
});

const rawBlockSchema = cmsBlockSchema.extend({
  homepage_section_id: z.string().uuid(),
});

const headingContentSchema = z
  .object({
    text_ar: z.string().trim().min(1).max(1000),
    text_en: z.string().trim().min(1).max(1000),
    level: z.union([z.literal(2), z.literal(3)]).default(2),
  })
  .strict();

const textContentSchema = z
  .object({
    text_ar: z.string().trim().min(1).max(20000),
    text_en: z.string().trim().min(1).max(20000),
  })
  .strict();

const imageContentSchema = z.object({}).strict();

const ctaContentSchema = z
  .object({
    label_ar: z.string().trim().min(1).max(160),
    label_en: z.string().trim().min(1).max(160),
    href: safeCmsHrefSchema,
  })
  .strict();

const productGridContentSchema = z
  .object({
    limit: z.number().int().min(1).max(12).default(4),
  })
  .strict();

const spacerContentSchema = z
  .object({
    size: z.enum(["small", "medium", "large"]).default("medium"),
  })
  .strict();

const collectionProductSchema = z.object({
  collection_id: z.string().uuid(),
  product_id: z.string().uuid(),
});

const productSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  department: z.enum(["fashion", "fragrance"]),
  name_ar: z.string().min(1),
  name_en: z.string().min(1),
  can_purchase: z.boolean(),
});

const variantPriceSchema = z.object({
  product_id: z.string().uuid(),
  price_piasters: z.number().int().safe().nonnegative(),
});

const productMediaSchema = z.object({
  product_id: z.string().uuid(),
  media_asset_id: z.string().uuid(),
  is_primary: z.boolean(),
  sort_order: z.number().int(),
});

export type PreparedBlock =
  | { id: string; kind: "heading"; text: string; level: 2 | 3 }
  | { id: string; kind: "text"; text: string }
  | { id: string; kind: "image"; mediaAssetId: string }
  | { id: string; kind: "cta"; label: string; href: string }
  | {
      id: string;
      kind: "product_grid";
      limit: number;
      collectionId: string | null;
      productId: string | null;
    }
  | { id: string; kind: "spacer"; size: "small" | "medium" | "large" };

export type HomepageProduct = {
  id: string;
  slug: string;
  department: "fashion" | "fragrance";
  name: string;
  image: { url: string; alt: string } | null;
  priceFromPiasters: number | null;
  preview: boolean;
};

export type HomepageBlock =
  | { id: string; kind: "heading"; text: string; level: 2 | 3 }
  | { id: string; kind: "text"; text: string }
  | { id: string; kind: "image"; url: string; alt: string }
  | { id: string; kind: "cta"; label: string; href: string }
  | { id: string; kind: "product_grid"; products: HomepageProduct[] }
  | { id: string; kind: "spacer"; size: "small" | "medium" | "large" };

export type HomepageSection = {
  id: string;
  type: z.infer<typeof sectionSchema>["section_type"];
  title: string | null;
  blocks: HomepageBlock[];
};

export type HomepageData = {
  sections: HomepageSection[];
  hasPublishedContent: boolean;
};

function localize(arabic: string, english: string, locale: StorefrontLocale) {
  return locale === "ar" ? arabic : english;
}

export function parseBlock(
  block: z.infer<typeof cmsBlockSchema>,
  locale: StorefrontLocale,
): PreparedBlock {
  const hasProductReference = block.collection_id !== null || block.product_id !== null;
  if (block.block_type !== "product_grid" && hasProductReference) {
    throw new Error(`CMS block ${block.id} has an unexpected product reference`);
  }

  if (block.block_type !== "image" && block.media_asset_id !== null) {
    throw new Error(`CMS block ${block.id} has an unexpected media reference`);
  }

  switch (block.block_type) {
    case "heading": {
      const content = headingContentSchema.parse(block.content);
      return {
        id: block.id,
        kind: "heading",
        text: localize(content.text_ar, content.text_en, locale),
        level: content.level,
      };
    }
    case "text": {
      const content = textContentSchema.parse(block.content);
      return {
        id: block.id,
        kind: "text",
        text: localize(content.text_ar, content.text_en, locale),
      };
    }
    case "image":
      imageContentSchema.parse(block.content);
      if (!block.media_asset_id) {
        throw new Error(`Image block ${block.id} must reference a media asset`);
      }
      return {
        id: block.id,
        kind: "image",
        mediaAssetId: block.media_asset_id,
      };
    case "cta": {
      const content = ctaContentSchema.parse(block.content);
      return {
        id: block.id,
        kind: "cta",
        label: localize(content.label_ar, content.label_en, locale),
        href: content.href,
      };
    }
    case "product_grid": {
      const content = productGridContentSchema.parse(block.content);
      if (block.collection_id && block.product_id) {
        throw new Error(
          `Product grid block ${block.id} cannot target both a collection and a product`,
        );
      }
      return {
        id: block.id,
        kind: "product_grid",
        limit: content.limit,
        collectionId: block.collection_id,
        productId: block.product_id,
      };
    }
    case "spacer": {
      const content = spacerContentSchema.parse(block.content);
      return { id: block.id, kind: "spacer", size: content.size };
    }
  }
}

export const getHomepageData = cache(
  async (requestedLocale: string): Promise<HomepageData> => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const [supabase, shell] = await Promise.all([
      createClient(),
      getStorefrontShell(locale),
    ]);

    const sectionsResult = await supabase
      .from("homepage_sections")
      .select("id, section_type, title_ar, title_en")
      .eq("status", "published")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    throwOnQueryError("homepage sections", sectionsResult.error);
    const sections = z
      .array(sectionSchema)
      .parse(sectionsResult.data ?? []);

    if (sections.length === 0) {
      return { sections: [], hasPublishedContent: false };
    }

    const sectionIds = sections.map((section) => section.id);
    const blocksResult = await supabase
      .from("cms_content_blocks")
      .select(
        "id, homepage_section_id, block_type, content, media_asset_id, collection_id, product_id",
      )
      .in("homepage_section_id", sectionIds)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    throwOnQueryError("homepage content blocks", blocksResult.error);
    const rawBlocks = z.array(rawBlockSchema).parse(blocksResult.data ?? []);
    const blocks = rawBlocks.map((block) => parseBlock(block, locale));
    const gridBlocks = blocks.filter(
      (block): block is Extract<PreparedBlock, { kind: "product_grid" }> =>
        block.kind === "product_grid",
    );
    const collectionIds = gridBlocks.flatMap((block) =>
      block.collectionId ? [block.collectionId] : [],
    );
    const collectionProductsResult =
      collectionIds.length > 0
        ? await supabase
            .from("collection_products")
            .select("collection_id, product_id")
            .in("collection_id", [...new Set(collectionIds)])
            .order("sort_order", { ascending: true })
            .order("product_id", { ascending: true })
        : null;

    if (collectionProductsResult) {
      throwOnQueryError(
        "homepage collection products",
        collectionProductsResult.error,
      );
    }

    const collectionProducts = z
      .array(collectionProductSchema)
      .parse(collectionProductsResult?.data ?? []);
    const productIdsByGrid = new Map<string, string[]>();

    for (const block of gridBlocks) {
      const productIds = block.productId
        ? [block.productId]
        : collectionProducts
            .filter((item) => item.collection_id === block.collectionId)
            .map((item) => item.product_id);
      productIdsByGrid.set(block.id, [...new Set(productIds)].slice(0, block.limit));
    }

    const requestedProductIds = [
      ...new Set([...productIdsByGrid.values()].flat()),
    ];
    let products: z.infer<typeof productSchema>[] = [];
    let variantPrices: z.infer<typeof variantPriceSchema>[] = [];
    let productMedia: z.infer<typeof productMediaSchema>[] = [];

    if (requestedProductIds.length > 0) {
      const [productsResult, pricesResult, productMediaResult] =
        await Promise.all([
          supabase
            .from("storefront_products")
            .select(
              "id, slug, department, name_ar, name_en, can_purchase",
            )
            .in("id", requestedProductIds),
          shell.site?.showPrices
            ? supabase
                .from("product_variants")
                .select("product_id, price_piasters")
                .in("product_id", requestedProductIds)
                .eq("is_active", true)
                .order("price_piasters", { ascending: true })
            : Promise.resolve(null),
          supabase
            .from("product_media")
            .select("product_id, media_asset_id, is_primary, sort_order")
            .in("product_id", requestedProductIds)
            .order("is_primary", { ascending: false })
            .order("sort_order", { ascending: true }),
        ]);

      throwOnQueryError("homepage products", productsResult.error);
      if (pricesResult) {
        throwOnQueryError("homepage product prices", pricesResult.error);
      }
      throwOnQueryError("homepage product media", productMediaResult.error);

      products = z.array(productSchema).parse(productsResult.data ?? []);
      variantPrices = z
        .array(variantPriceSchema)
        .parse(pricesResult?.data ?? []);
      productMedia = z
        .array(productMediaSchema)
        .parse(productMediaResult.data ?? []);
    }

    const mediaAssetIds = [
      ...blocks.flatMap((block) =>
        block.kind === "image" ? [block.mediaAssetId] : [],
      ),
      ...productMedia.map((item) => item.media_asset_id),
    ];
    const mediaAssets = await loadPublicMediaAssets(
      supabase,
      mediaAssetIds,
      locale,
    );
    const imageByProductId = new Map<string, string>();

    for (const item of productMedia) {
      if (!imageByProductId.has(item.product_id)) {
        imageByProductId.set(item.product_id, item.media_asset_id);
      }
    }

    const priceByProductId = new Map<string, number>();
    for (const item of variantPrices) {
      const currentPrice = priceByProductId.get(item.product_id);
      if (currentPrice === undefined || item.price_piasters < currentPrice) {
        priceByProductId.set(item.product_id, item.price_piasters);
      }
    }

    const productById = new Map(
      products.map((product) => {
        const imageAssetId = imageByProductId.get(product.id);
        const image = imageAssetId ? mediaAssets.get(imageAssetId) ?? null : null;
        const pricePiasters = priceByProductId.get(product.id);
        const { canPurchase, fragranceLocked } = resolveProductPurchaseGate(
          product.department,
          product.can_purchase,
        );

        return [
          product.id,
          {
            id: product.id,
            slug: product.slug,
            department: product.department,
            name: localize(product.name_ar, product.name_en, locale),
            image,
            priceFromPiasters:
              shell.site?.showPrices &&
              canPurchase &&
              pricePiasters !== undefined
                ? pricePiasters
                : null,
            preview: fragranceLocked,
          },
        ] as const;
      }),
    );

    const localizedSections: HomepageSection[] = sections.map((section) => {
      const sectionBlocks = rawBlocks
        .filter((block) => block.homepage_section_id === section.id)
        .map((rawBlock) => {
          const block = blocks.find((item) => item.id === rawBlock.id);
          if (!block) {
            throw new Error(`Unable to resolve homepage block ${rawBlock.id}`);
          }

          if (block.kind === "image") {
            const image = mediaAssets.get(block.mediaAssetId);
            if (!image) {
              throw new Error(
                `Homepage image ${block.mediaAssetId} was not loaded`,
              );
            }
            return {
              id: block.id,
              kind: "image" as const,
              url: image.url,
              alt: image.alt,
            };
          }

          if (block.kind === "product_grid") {
            return {
              id: block.id,
              kind: "product_grid" as const,
              products: (productIdsByGrid.get(block.id) ?? [])
                .map((productId) => productById.get(productId))
                .filter((product): product is HomepageProduct =>
                  Boolean(product),
                ),
            };
          }

          return block;
        });

      return {
        id: section.id,
        type: section.section_type,
        title: localize(
          section.title_ar ?? "",
          section.title_en ?? "",
          locale,
        ).trim() || null,
        blocks: sectionBlocks,
      };
    });

    const hasPublishedContent = localizedSections.some(
      (section) =>
        section.title !== null ||
        section.blocks.some(
          (block) =>
            block.kind !== "spacer" &&
            (block.kind !== "product_grid" || block.products.length > 0),
        ),
    );

    return { sections: localizedSections, hasPublishedContent };
  },
);
