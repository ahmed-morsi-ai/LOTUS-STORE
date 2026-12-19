import { z } from "zod";

export const MEDIA_PAGE_SIZE = 24;

export const mediaMimeSchema = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export const mediaAssetSchema = z.object({
  id: z.string().uuid(),
  storage_path: z.string().min(1).max(1024),
  original_name: z.string().min(1).max(255),
  mime_type: mediaMimeSchema,
  file_size_bytes: z.number().int().positive().max(10485760),
  alt_ar: z.string().min(1).max(500),
  alt_en: z.string().min(1).max(500),
  created_at: z.string().datetime({ offset: true }),
});

export const mediaAssetViewSchema = mediaAssetSchema.transform((asset) => ({
  id: asset.id,
  storagePath: asset.storage_path,
  originalName: asset.original_name,
  mimeType: asset.mime_type,
  fileSizeBytes: asset.file_size_bytes,
  altAr: asset.alt_ar,
  altEn: asset.alt_en,
  createdAt: asset.created_at,
}));

export const mediaLibraryQuerySchema = z.object({
  locale: z.enum(["ar", "en"]),
  query: z
    .string()
    .trim()
    .max(80)
    .regex(/^[\p{L}\p{N} ._-]*$/u)
    .default(""),
  mimeType: mediaMimeSchema.nullable().default(null),
  page: z.number().int().safe().min(0).max(10000).default(0),
});

export const mediaAltInputSchema = z.object({
  locale: z.enum(["ar", "en"]),
  id: z.string().uuid(),
  altAr: z.string().trim().min(1).max(500),
  altEn: z.string().trim().min(1).max(500),
});

export type MediaMimeType = z.infer<typeof mediaMimeSchema>;
export type MediaAsset = z.infer<typeof mediaAssetViewSchema> & {
  publicUrl: string;
};
export type MediaLibraryQuery = z.infer<typeof mediaLibraryQuerySchema>;

export type MediaActionResult =
  | Readonly<{ ok: true; asset?: MediaAsset }>
  | Readonly<{
      ok: false;
      code:
        | "invalid"
        | "not_configured"
        | "unavailable"
        | "duplicate"
        | "in_use"
        | "missing"
        | "cleanup_failed"
        | "storage_cleanup_failed";
    }>;
