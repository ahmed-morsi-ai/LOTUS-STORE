import "server-only";

import type { AdminSupabaseClient } from "@/lib/auth/admin";
import {
  cmsContentPageSchema,
  cmsFaqSchema,
  cmsHomepageSectionSchema,
  cmsMenuSchema,
  cmsNavigationItemSchema,
  cmsSettingsSchema,
  cmsTrustSchema,
} from "@/modules/admin/cms-contract";

export async function loadCmsHomepage(supabase: AdminSupabaseClient) {
  const { data, error } = await supabase
    .from("homepage_sections")
    .select("id, section_type, title_ar, title_en, status, sort_order, starts_at, ends_at")
    .order("sort_order")
    .order("id");
  if (error) return { status: "error" as const };
  const parsed = cmsHomepageSectionSchema.array().safeParse(data);
  if (!parsed.success) return { status: "error" as const };

  const ids = parsed.data.map((section) => section.id);
  const blocks = ids.length
    ? await supabase
        .from("cms_content_blocks")
        .select("id, homepage_section_id, block_type, content, media_asset_id, collection_id, product_id, sort_order")
        .in("homepage_section_id", ids)
        .order("sort_order")
        .order("id")
    : { data: [], error: null };
  if (blocks.error) return { status: "error" as const };
  return { status: "ready" as const, sections: parsed.data, blocks: blocks.data };
}

export async function loadCmsPages(supabase: AdminSupabaseClient) {
  const { data, error } = await supabase
    .from("content_pages")
    .select("id, slug, title_ar, title_en, seo_title_ar, seo_title_en, seo_description_ar, seo_description_en, status, requires_legal_review")
    .order("slug");
  if (error) return { status: "error" as const };
  const parsed = cmsContentPageSchema.array().safeParse(data);
  return parsed.success
    ? { status: "ready" as const, pages: parsed.data }
    : { status: "error" as const };
}

export async function loadCmsFaq(supabase: AdminSupabaseClient) {
  const [faq, trust] = await Promise.all([
    supabase.from("faq_items").select("id, question_ar, question_en, answer_ar, answer_en, status, sort_order").order("sort_order").order("id"),
    supabase.from("trust_pillars").select("id, title_ar, title_en, description_ar, description_en, icon_key, status, sort_order").order("sort_order").order("id"),
  ]);
  if (faq.error || trust.error) return { status: "error" as const };
  const faqParsed = cmsFaqSchema.array().safeParse(faq.data);
  const trustParsed = cmsTrustSchema.array().safeParse(trust.data);
  return faqParsed.success && trustParsed.success
    ? { status: "ready" as const, faq: faqParsed.data, trust: trustParsed.data }
    : { status: "error" as const };
}

export async function loadCmsNavigation(supabase: AdminSupabaseClient) {
  const [menus, items] = await Promise.all([
    supabase.from("navigation_menus").select("id, menu_key, status").order("menu_key"),
    supabase.from("navigation_items").select("id, menu_id, label_ar, label_en, href, status, sort_order").order("sort_order").order("id"),
  ]);
  if (menus.error || items.error) return { status: "error" as const };
  const menusParsed = cmsMenuSchema.array().safeParse(menus.data);
  const itemsParsed = cmsNavigationItemSchema.array().safeParse(items.data);
  return menusParsed.success && itemsParsed.success
    ? { status: "ready" as const, menus: menusParsed.data, items: itemsParsed.data }
    : { status: "error" as const };
}

export async function loadCmsSettings(supabase: AdminSupabaseClient) {
  const { data, error } = await supabase
    .from("site_settings")
    .select("id, brand_name_ar, brand_name_en, tagline_ar, tagline_en, logo_asset_id, contact_email, contact_phone, contact_address_ar, contact_address_en, whatsapp_number, working_hours_ar, working_hours_en, cod_enabled, fragrance_sales_enabled, online_payments_enabled, maintenance_mode, show_prices, legal_draft_notice_enabled, currency, cod_fee_piasters, free_shipping_threshold_piasters")
    .eq("id", 1)
    .maybeSingle();
  if (error) return { status: "error" as const };
  const parsed = cmsSettingsSchema.safeParse(data);
  return parsed.success
    ? { status: "ready" as const, settings: parsed.data }
    : { status: "error" as const };
}
