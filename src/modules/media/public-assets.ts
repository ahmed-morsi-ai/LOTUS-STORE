import { z } from "zod";
import { publicHttpUrlSchema } from "@/lib/validation/urls";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

const publicMediaAssetSchema = z.object({
  id: z.string().uuid(),
  storage_path: z.string().min(1),
  alt_ar: z.string().min(1),
  alt_en: z.string().min(1),
});

export async function loadPublicMediaAssets(
  supabase: ServerSupabaseClient,
  assetIds: string[],
  locale: "ar" | "en",
) {
  const uniqueIds = [...new Set(assetIds)];
  if (uniqueIds.length === 0) {
    return new Map<string, { url: string; alt: string }>();
  }

  const result = await supabase
    .from("media_assets")
    .select("id, storage_path, alt_ar, alt_en")
    .in("id", uniqueIds);

  if (result.error) {
    throw new Error(`Unable to load public media: ${result.error.message}`);
  }

  const assets = z.array(publicMediaAssetSchema).parse(result.data ?? []);
  const byId = new Map(
    assets.map((asset) => {
      const { data } = supabase.storage
        .from("lotus-storefront-media")
        .getPublicUrl(asset.storage_path);

      return [
        asset.id,
        {
          url: publicHttpUrlSchema.parse(data.publicUrl),
          alt: locale === "ar" ? asset.alt_ar : asset.alt_en,
        },
      ] as const;
    }),
  );

  for (const assetId of uniqueIds) {
    if (!byId.has(assetId)) {
      throw new Error(
        `Published content references unavailable media asset ${assetId}`,
      );
    }
  }

  return byId;
}
