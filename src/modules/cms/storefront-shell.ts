import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import {
  publicHttpUrlSchema,
  safeCmsHrefSchema,
} from "@/lib/validation/urls";

const localeSchema = z.enum(["ar", "en"]);

const optionalTextSchema = z
  .string()
  .nullable()
  .transform((value) => value?.trim() || null);
const emailSchema = z
  .union([z.string().trim().email(), z.literal("")])
  .nullable()
  .transform((value) => value || null);
const whatsappNumberSchema = z
  .union([
    z.string().regex(/^\+?[1-9][0-9]{7,14}$/),
    z.literal(""),
  ])
  .nullable()
  .transform((value) => value || null);

const siteSettingsSchema = z.object({
  brand_name_ar: optionalTextSchema,
  brand_name_en: optionalTextSchema,
  tagline_ar: optionalTextSchema,
  tagline_en: optionalTextSchema,
  logo_asset_id: z.string().uuid().nullable(),
  show_prices: z.boolean(),
  contact_email: emailSchema,
  contact_phone: optionalTextSchema,
  whatsapp_number: whatsappNumberSchema,
  contact_address_ar: optionalTextSchema,
  contact_address_en: optionalTextSchema,
  working_hours_ar: optionalTextSchema,
  working_hours_en: optionalTextSchema,
  legal_draft_notice_enabled: z.boolean(),
});

const logoAssetSchema = z.object({
  storage_path: z.string().min(1),
  alt_ar: z.string().min(1),
  alt_en: z.string().min(1),
});

const menuSchema = z.object({
  id: z.string().uuid(),
  menu_key: z.enum(["primary", "footer"]),
});

const navigationItemSchema = z.object({
  id: z.string().uuid(),
  menu_id: z.string().uuid(),
  label_ar: z.string().min(1),
  label_en: z.string().min(1),
  href: safeCmsHrefSchema,
});

const announcementSchema = z.object({
  id: z.string().uuid(),
  message_ar: z.string().min(1),
  message_en: z.string().min(1),
  href: safeCmsHrefSchema.nullable(),
});

const socialLinkSchema = z.object({
  id: z.string().uuid(),
  label_ar: z.string().min(1),
  label_en: z.string().min(1),
  href: publicHttpUrlSchema,
});

export function throwOnQueryError(
  resource: string,
  error: { message: string } | null,
) {
  if (error) {
    throw new Error(`Unable to load storefront ${resource}: ${error.message}`);
  }
}

export type StorefrontLocale = z.infer<typeof localeSchema>;

export type StorefrontShellData = {
  site: {
    brandName: string | null;
    tagline: string | null;
    showPrices: boolean;
    logo: {
      url: string;
      alt: string;
    } | null;
    contactEmail: string | null;
    contactPhone: string | null;
    whatsappNumber: string | null;
    contactAddress: string | null;
    workingHours: string | null;
    legalDraftNoticeEnabled: boolean;
  } | null;
  announcements: Array<{
    id: string;
    message: string;
    href: string | null;
  }>;
  primaryNavigation: Array<{
    id: string;
    label: string;
    href: string;
  }>;
  footerNavigation: Array<{
    id: string;
    label: string;
    href: string;
  }>;
  socialLinks: Array<{
    id: string;
    label: string;
    href: string;
  }>;
};

export const getStorefrontShell = cache(
  async (requestedLocale: string): Promise<StorefrontShellData> => {
    const locale = localeSchema.parse(requestedLocale);
    if (!isPublicSupabaseConfigured()) {
      return {
        site: null,
        announcements: [],
        primaryNavigation: [],
        footerNavigation: [],
        socialLinks: [],
      };
    }

    const supabase = await createClient();

    const [
      settingsResult,
      announcementsResult,
      menusResult,
      socialLinksResult,
    ] = await Promise.all([
      supabase
        .from("site_settings")
        .select(
          "brand_name_ar, brand_name_en, tagline_ar, tagline_en, logo_asset_id, show_prices, contact_email, contact_phone, whatsapp_number, contact_address_ar, contact_address_en, working_hours_ar, working_hours_en, legal_draft_notice_enabled",
        )
        .eq("id", 1)
        .maybeSingle(),
      supabase
        .from("announcements")
        .select("id, message_ar, message_en, href")
        .eq("status", "published")
        .order("created_at", { ascending: false }),
      supabase
        .from("navigation_menus")
        .select("id, menu_key")
        .eq("status", "published")
        .in("menu_key", ["primary", "footer"]),
      supabase
        .from("social_links")
        .select("id, label_ar, label_en, href")
        .eq("status", "published")
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true }),
    ]);

    throwOnQueryError("site settings", settingsResult.error);
    throwOnQueryError("announcements", announcementsResult.error);
    throwOnQueryError("navigation menus", menusResult.error);
    throwOnQueryError("social links", socialLinksResult.error);

    const settings = settingsResult.data
      ? siteSettingsSchema.parse(settingsResult.data)
      : null;
    const announcements = z
      .array(announcementSchema)
      .parse(announcementsResult.data ?? []);
    const menus = z.array(menuSchema).parse(menusResult.data ?? []);
    const socialLinks = z
      .array(socialLinkSchema)
      .parse(socialLinksResult.data ?? []);

    let logo: NonNullable<StorefrontShellData["site"]>["logo"] = null;

    if (settings?.logo_asset_id) {
      const { data: logoData, error: logoError } = await supabase
        .from("media_assets")
        .select("storage_path, alt_ar, alt_en")
        .eq("id", settings.logo_asset_id)
        .maybeSingle();

      throwOnQueryError("brand logo", logoError);

      if (!logoData) {
        throw new Error("The configured brand logo is not publicly available");
      }

      const asset = logoAssetSchema.parse(logoData);
      const { data } = supabase.storage
        .from("lotus-storefront-media")
        .getPublicUrl(asset.storage_path);
      const publicUrl = publicHttpUrlSchema.parse(data.publicUrl);

      logo = {
        url: publicUrl,
        alt: locale === "ar" ? asset.alt_ar : asset.alt_en,
      };
    }

    const menuIds = menus.map((menu) => menu.id);
    let navigationItems: z.infer<typeof navigationItemSchema>[] = [];

    if (menuIds.length > 0) {
      const navigationItemsResult = await supabase
        .from("navigation_items")
        .select("id, menu_id, label_ar, label_en, href")
        .in("menu_id", menuIds)
        .eq("status", "published")
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true });

      throwOnQueryError("navigation items", navigationItemsResult.error);
      navigationItems = z
        .array(navigationItemSchema)
        .parse(navigationItemsResult.data ?? []);
    }

    const localizedLabel = (labelAr: string, labelEn: string) =>
      locale === "ar" ? labelAr : labelEn;
    const itemsForMenu = (menuKey: "primary" | "footer") => {
      const menu = menus.find((item) => item.menu_key === menuKey);
      return menu
        ? navigationItems
            .filter((item) => item.menu_id === menu.id)
            .map((item) => ({
              id: item.id,
              label: localizedLabel(item.label_ar, item.label_en),
              href: item.href,
            }))
        : [];
    };

    return {
      site: settings
        ? {
            brandName: localizedLabel(
              settings.brand_name_ar ?? "",
              settings.brand_name_en ?? "",
            ).trim() || null,
            tagline: localizedLabel(
              settings.tagline_ar ?? "",
              settings.tagline_en ?? "",
            ).trim() || null,
            showPrices: settings.show_prices,
            logo,
            contactEmail: settings.contact_email,
            contactPhone: settings.contact_phone,
            whatsappNumber: settings.whatsapp_number,
            contactAddress:
              locale === "ar"
                ? settings.contact_address_ar
                : settings.contact_address_en,
            workingHours:
              locale === "ar"
                ? settings.working_hours_ar
                : settings.working_hours_en,
            legalDraftNoticeEnabled: settings.legal_draft_notice_enabled,
          }
        : null,
      announcements: announcements.map((item) => ({
        id: item.id,
        message: localizedLabel(item.message_ar, item.message_en),
        href: item.href,
      })),
      primaryNavigation: itemsForMenu("primary"),
      footerNavigation: itemsForMenu("footer"),
      socialLinks: socialLinks.map((item) => ({
        id: item.id,
        label: localizedLabel(item.label_ar, item.label_en),
        href: item.href,
      })),
    };
  },
);
