import { cache } from "react";
import { z } from "zod";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  cmsBlockSchema,
  parseBlock,
  type HomepageBlock,
  type PreparedBlock,
} from "@/modules/cms/homepage";
import {
  getStorefrontShell,
  throwOnQueryError,
  type StorefrontLocale,
} from "@/modules/cms/storefront-shell";
import {
  loadProductCards,
  queryProductsByIds,
} from "@/modules/catalog/storefront";
import { loadPublicMediaAssets } from "@/modules/media/public-assets";

const pageSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  title_ar: z.string().trim().min(1).max(240),
  title_en: z.string().trim().min(1).max(240),
  seo_title_ar: z.string().nullable(),
  seo_title_en: z.string().nullable(),
  seo_description_ar: z.string().nullable(),
  seo_description_en: z.string().nullable(),
});

const collectionProductSchema = z.object({
  collection_id: z.string().uuid(),
  product_id: z.string().uuid(),
});

export type ContentPageData = Readonly<{
  slug: string;
  title: string;
  seoTitle: string | null;
  seoDescription: string | null;
  showLegalDraftNotice: boolean;
  blocks: HomepageBlock[];
}>;

const legalPageSlugPattern =
  /(?:^|-)(?:privacy|terms|shipping|return|returns|exchange|consumer|policy|policies)(?:-|$)/;

function localize(
  arabic: string | null,
  english: string | null,
  locale: StorefrontLocale,
) {
  return (locale === "ar" ? arabic : english)?.trim() || null;
}

export const getContentPage = cache(
  async (
    requestedLocale: string,
    requestedSlug: string,
  ): Promise<ContentPageData | null> => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const slug = z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .parse(requestedSlug);
    if (!isPublicSupabaseConfigured()) {
      return null;
    }
    const [supabase, shell] = await Promise.all([
      createClient(),
      getStorefrontShell(locale),
    ]);

    const pageResult = await supabase
      .from("content_pages")
      .select(
        "id, slug, title_ar, title_en, seo_title_ar, seo_title_en, seo_description_ar, seo_description_en",
      )
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();

    throwOnQueryError("content page", pageResult.error);
    if (!pageResult.data) {
      return null;
    }

    const page = pageSchema.parse(pageResult.data);
    const blocksResult = await supabase
      .from("cms_content_blocks")
      .select(
        "id, block_type, content, media_asset_id, collection_id, product_id",
      )
      .eq("page_id", page.id)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    throwOnQueryError("content page blocks", blocksResult.error);
    const rawBlocks = z.array(cmsBlockSchema).parse(blocksResult.data ?? []);
    const preparedBlocks = rawBlocks.map((block) => parseBlock(block, locale));
    const productGrids = preparedBlocks.filter(
      (block): block is Extract<PreparedBlock, { kind: "product_grid" }> =>
        block.kind === "product_grid",
    );
    const collectionIds = [
      ...new Set(
        productGrids.flatMap((block) =>
          block.collectionId ? [block.collectionId] : [],
        ),
      ),
    ];
    const collectionProductsResult =
      collectionIds.length > 0
        ? await supabase
            .from("collection_products")
            .select("collection_id, product_id")
            .in("collection_id", collectionIds)
            .order("sort_order", { ascending: true })
            .order("product_id", { ascending: true })
        : null;

    if (collectionProductsResult) {
      throwOnQueryError(
        "content page collection products",
        collectionProductsResult.error,
      );
    }

    const collectionProducts = z
      .array(collectionProductSchema)
      .parse(collectionProductsResult?.data ?? []);
    const productIdsByGrid = new Map<string, string[]>();

    for (const block of productGrids) {
      const productIds = block.productId
        ? [block.productId]
        : collectionProducts
            .filter((item) => item.collection_id === block.collectionId)
            .map((item) => item.product_id);
      productIdsByGrid.set(block.id, [...new Set(productIds)].slice(0, block.limit));
    }

    const productIds = [...new Set([...productIdsByGrid.values()].flat())];
    const productRows = await queryProductsByIds(supabase, productIds);
    const productCards = await loadProductCards(
      supabase,
      productRows,
      locale,
      shell.site?.showPrices ?? false,
    );
    const cardsById = new Map(productCards.map((card) => [card.id, card]));
    const imageAssetIds = preparedBlocks.flatMap((block) =>
      block.kind === "image" ? [block.mediaAssetId] : [],
    );
    const images = await loadPublicMediaAssets(
      supabase,
      imageAssetIds,
      locale,
    );
    const blocks = preparedBlocks.flatMap<HomepageBlock>((block) => {
      if (block.kind === "image") {
        const image = images.get(block.mediaAssetId);
        if (!image) {
          throw new Error(
            `Content page image ${block.mediaAssetId} was not loaded`,
          );
        }
        return [{ id: block.id, kind: "image", ...image }];
      }

      if (block.kind === "product_grid") {
        return [
          {
            id: block.id,
            kind: "product_grid",
            products: (productIdsByGrid.get(block.id) ?? [])
              .map((productId) => cardsById.get(productId))
              .filter((product) => product !== undefined),
          },
        ];
      }

      return [block];
    });

    return {
      slug: page.slug,
      title:
        localize(page.title_ar, page.title_en, locale) ??
        (locale === "ar" ? page.title_ar : page.title_en),
      seoTitle: localize(page.seo_title_ar, page.seo_title_en, locale),
      seoDescription: localize(
        page.seo_description_ar,
        page.seo_description_en,
        locale,
      ),
      showLegalDraftNotice:
        Boolean(shell.site?.legalDraftNoticeEnabled) &&
        legalPageSlugPattern.test(page.slug),
      blocks,
    };
  },
);
