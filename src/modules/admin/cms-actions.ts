"use server";

import { z } from "zod";
import { requireAdminRole } from "@/lib/auth/admin";
import { safeCmsHrefSchema } from "@/lib/validation/urls";
import { parsePiasters } from "@/modules/admin/money";
import { revalidateAdminCms } from "@/modules/admin/revalidation";

const localeSchema = z.enum(["ar", "en"]);
const statusSchema = z.enum(["draft", "published", "archived"]);
const sortSchema = z.number().int().min(-2147483648).max(2147483647);
const uuidSchema = z.string().uuid();

async function access(localeValue: unknown, ownerOnly = false) {
  const locale = localeSchema.safeParse(localeValue);
  if (!locale.success) return null;
  const access = await requireAdminRole(
    ownerOnly ? ["owner"] : ["owner", "catalog_manager"],
    locale.data,
  );
  return access.status === "authorized" ? access : null;
}

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function optionalText(formData: FormData, key: string) {
  const value = formString(formData, key).trim();
  return value ? value : null;
}

function duplicate(code: string) {
  return code === "23505";
}

export async function saveHomepageSectionAction(formData: FormData) {
  const locale = formString(formData, "locale");
  const accessData = await access(locale);
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const parsed = z.object({
    id: z.string().uuid().optional(),
    sectionType: z.enum(["hero", "editorial", "category_feature", "product_rail", "story", "trust", "custom"]),
    titleAr: z.string().trim().max(240),
    titleEn: z.string().trim().max(240),
    status: statusSchema,
    sortOrder: sortSchema,
  }).safeParse({
    id: optionalText(formData, "id") ?? undefined,
    sectionType: formString(formData, "section_type"),
    titleAr: formString(formData, "title_ar"),
    titleEn: formString(formData, "title_en"),
    status: formString(formData, "status"),
    sortOrder: Number(formString(formData, "sort_order") || "0"),
  });
  if (!parsed.success) return { ok: false as const, code: "invalid" as const };
  const values = {
    section_type: parsed.data.sectionType,
    title_ar: parsed.data.titleAr || null,
    title_en: parsed.data.titleEn || null,
    status: parsed.data.status,
    sort_order: parsed.data.sortOrder,
  };
  const result = parsed.data.id
    ? await accessData.supabase.from("homepage_sections").update(values).eq("id", parsed.data.id)
    : await accessData.supabase.from("homepage_sections").insert(values);
  if (result.error) {
    console.error("Admin homepage section mutation failed", result.error);
    return { ok: false as const, code: duplicate(result.error.code) ? "duplicate" as const : "unavailable" as const };
  }
  revalidateAdminCms(accessData.locale, "homepage");
  return { ok: true as const };
}

export async function deleteHomepageSectionAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const id = uuidSchema.safeParse(formString(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const result = await accessData.supabase.from("homepage_sections").delete().eq("id", id.data);
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidateAdminCms(accessData.locale, "homepage");
  return { ok: true as const };
}

export async function saveContentPageAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const parsed = z.object({
    id: z.string().uuid().optional(),
    slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(160),
    titleAr: z.string().trim().min(1).max(240),
    titleEn: z.string().trim().min(1).max(240),
    seoTitleAr: z.string().trim().max(240),
    seoTitleEn: z.string().trim().max(240),
    seoDescriptionAr: z.string().trim().max(500),
    seoDescriptionEn: z.string().trim().max(500),
    status: statusSchema,
    requiresLegalReview: z.boolean(),
  }).safeParse({
    id: optionalText(formData, "id") ?? undefined,
    slug: formString(formData, "slug"),
    titleAr: formString(formData, "title_ar"),
    titleEn: formString(formData, "title_en"),
    seoTitleAr: formString(formData, "seo_title_ar"),
    seoTitleEn: formString(formData, "seo_title_en"),
    seoDescriptionAr: formString(formData, "seo_description_ar"),
    seoDescriptionEn: formString(formData, "seo_description_en"),
    status: formString(formData, "status"),
    requiresLegalReview: formString(formData, "requires_legal_review") === "true",
  });
  if (!parsed.success) return { ok: false as const, code: "invalid" as const };
  const values = {
    slug: parsed.data.slug,
    title_ar: parsed.data.titleAr,
    title_en: parsed.data.titleEn,
    seo_title_ar: parsed.data.seoTitleAr || null,
    seo_title_en: parsed.data.seoTitleEn || null,
    seo_description_ar: parsed.data.seoDescriptionAr || null,
    seo_description_en: parsed.data.seoDescriptionEn || null,
    status: parsed.data.status,
    requires_legal_review: parsed.data.requiresLegalReview,
  };
  const result = parsed.data.id
    ? await accessData.supabase.from("content_pages").update(values).eq("id", parsed.data.id)
    : await accessData.supabase.from("content_pages").insert(values);
  if (result.error) return { ok: false as const, code: duplicate(result.error.code) ? "duplicate" as const : "unavailable" as const };
  revalidateAdminCms(accessData.locale, "pages");
  return { ok: true as const };
}

export async function deleteContentPageAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const id = uuidSchema.safeParse(formString(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const result = await accessData.supabase.from("content_pages").delete().eq("id", id.data);
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidateAdminCms(accessData.locale, "pages");
  return { ok: true as const };
}

export async function saveFaqAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const kind = formString(formData, "kind");
  const id = optionalText(formData, "id");
  const status = statusSchema.safeParse(formString(formData, "status"));
  const sortOrder = sortSchema.safeParse(Number(formString(formData, "sort_order") || "0"));
  if (!status.success || !sortOrder.success) return { ok: false as const, code: "invalid" as const };

  if (kind === "faq") {
    const parsed = z.object({ questionAr: z.string().trim().min(1).max(500), questionEn: z.string().trim().min(1).max(500), answerAr: z.string().trim().min(1), answerEn: z.string().trim().min(1) }).safeParse({
      questionAr: formString(formData, "question_ar"), questionEn: formString(formData, "question_en"), answerAr: formString(formData, "answer_ar"), answerEn: formString(formData, "answer_en"),
    });
    if (!parsed.success) return { ok: false as const, code: "invalid" as const };
    const values = { question_ar: parsed.data.questionAr, question_en: parsed.data.questionEn, answer_ar: parsed.data.answerAr, answer_en: parsed.data.answerEn, status: status.data, sort_order: sortOrder.data };
    const result = id ? await accessData.supabase.from("faq_items").update(values).eq("id", id) : await accessData.supabase.from("faq_items").insert(values);
    if (result.error) return { ok: false as const, code: "unavailable" as const };
  } else if (kind === "trust") {
    const parsed = z.object({ titleAr: z.string().trim().min(1).max(200), titleEn: z.string().trim().min(1).max(200), descriptionAr: z.string().trim().max(1000), descriptionEn: z.string().trim().max(1000), iconKey: z.string().trim().max(80) }).safeParse({
      titleAr: formString(formData, "title_ar"), titleEn: formString(formData, "title_en"), descriptionAr: formString(formData, "description_ar"), descriptionEn: formString(formData, "description_en"), iconKey: formString(formData, "icon_key"),
    });
    if (!parsed.success) return { ok: false as const, code: "invalid" as const };
    const values = { title_ar: parsed.data.titleAr, title_en: parsed.data.titleEn, description_ar: parsed.data.descriptionAr || null, description_en: parsed.data.descriptionEn || null, icon_key: parsed.data.iconKey || null, status: status.data, sort_order: sortOrder.data };
    const result = id ? await accessData.supabase.from("trust_pillars").update(values).eq("id", id) : await accessData.supabase.from("trust_pillars").insert(values);
    if (result.error) return { ok: false as const, code: "unavailable" as const };
  } else {
    return { ok: false as const, code: "invalid" as const };
  }
  revalidateAdminCms(accessData.locale, "faq");
  return { ok: true as const };
}

export async function deleteCmsItemAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const kind = formString(formData, "kind");
  const id = uuidSchema.safeParse(formString(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const table = kind === "faq" ? "faq_items" : kind === "trust" ? "trust_pillars" : kind === "navigation" ? "navigation_items" : null;
  if (!table) return { ok: false as const, code: "invalid" as const };
  const result = await accessData.supabase.from(table).delete().eq("id", id.data);
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidateAdminCms(accessData.locale, kind === "navigation" ? "navigation" : "faq");
  return { ok: true as const };
}

export async function saveNavigationAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const parsed = z.object({
    id: z.string().uuid().optional(),
    menuKey: z.enum(["primary", "footer"]),
    labelAr: z.string().trim().min(1).max(160),
    labelEn: z.string().trim().min(1).max(160),
    href: safeCmsHrefSchema,
    status: statusSchema,
    sortOrder: sortSchema,
  }).safeParse({
    id: optionalText(formData, "id") ?? undefined,
    menuKey: formString(formData, "menu_key"),
    labelAr: formString(formData, "label_ar"),
    labelEn: formString(formData, "label_en"),
    href: formString(formData, "href"),
    status: formString(formData, "status"),
    sortOrder: Number(formString(formData, "sort_order") || "0"),
  });
  if (!parsed.success) return { ok: false as const, code: "invalid" as const };
  const menu = await accessData.supabase.from("navigation_menus").select("id").eq("menu_key", parsed.data.menuKey).maybeSingle();
  if (menu.error || !menu.data) return { ok: false as const, code: "unavailable" as const };
  const values = { menu_id: menu.data.id, label_ar: parsed.data.labelAr, label_en: parsed.data.labelEn, href: parsed.data.href, status: parsed.data.status, sort_order: parsed.data.sortOrder };
  const result = parsed.data.id
    ? await accessData.supabase.from("navigation_items").update(values).eq("id", parsed.data.id)
    : await accessData.supabase.from("navigation_items").insert(values);
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidateAdminCms(accessData.locale, "navigation");
  return { ok: true as const };
}

export async function saveNavigationMenuAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const parsed = z.object({
    id: z.string().uuid().optional(),
    menuKey: z.enum(["primary", "footer"]),
    status: statusSchema,
  }).safeParse({
    id: optionalText(formData, "id") ?? undefined,
    menuKey: formString(formData, "menu_key"),
    status: formString(formData, "status"),
  });
  if (!parsed.success) return { ok: false as const, code: "invalid" as const };
  const values = { menu_key: parsed.data.menuKey, status: parsed.data.status };
  const result = parsed.data.id
    ? await accessData.supabase.from("navigation_menus")
        .update(values)
        .eq("id", parsed.data.id)
        .select("id")
        .maybeSingle()
    : await accessData.supabase.from("navigation_menus")
        .insert(values)
        .select("id")
        .single();
  if (result.error) {
    console.error("Admin navigation menu mutation failed", result.error);
    return {
      ok: false as const,
      code: result.error.code === "23505" ? "duplicate" as const : "unavailable" as const,
    };
  }
  if (!result.data) return { ok: false as const, code: "missing" as const };
  revalidateAdminCms(accessData.locale, "navigation");
  return { ok: true as const };
}

export async function saveHomepageBlockAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const parsed = z.object({
    id: z.string().uuid().optional(),
    sectionId: z.string().uuid(),
    blockType: z.enum(["heading", "text", "image", "cta", "product_grid", "spacer"]),
    sortOrder: sortSchema,
    contentJson: z.string().max(20000),
  }).safeParse({
    id: optionalText(formData, "id") ?? undefined,
    sectionId: formString(formData, "section_id"),
    blockType: formString(formData, "block_type"),
    sortOrder: Number(formString(formData, "sort_order") || "0"),
    contentJson: formString(formData, "content_json") || "{}",
  });
  if (!parsed.success) return { ok: false as const, code: "invalid" as const };
  let content: unknown;
  try { content = JSON.parse(parsed.data.contentJson); } catch { return { ok: false as const, code: "invalid" as const }; }
  if (!content || typeof content !== "object" || Array.isArray(content)) return { ok: false as const, code: "invalid" as const };
  const mediaId = optionalText(formData, "media_asset_id");
  const collectionId = optionalText(formData, "collection_id");
  const productId = optionalText(formData, "product_id");
  if (parsed.data.blockType === "image" && !mediaId) return { ok: false as const, code: "invalid" as const };
  const values = {
    homepage_section_id: parsed.data.sectionId,
    block_type: parsed.data.blockType,
    content,
    media_asset_id: parsed.data.blockType === "image" ? mediaId : null,
    collection_id: parsed.data.blockType === "product_grid" ? collectionId : null,
    product_id: parsed.data.blockType === "product_grid" ? productId : null,
    sort_order: parsed.data.sortOrder,
  };
  const result = parsed.data.id
    ? await accessData.supabase.from("cms_content_blocks").update(values).eq("id", parsed.data.id)
    : await accessData.supabase.from("cms_content_blocks").insert(values);
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidateAdminCms(accessData.locale, "homepage");
  return { ok: true as const };
}

export async function deleteHomepageBlockAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"));
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const id = uuidSchema.safeParse(formString(formData, "id"));
  if (!id.success) return { ok: false as const, code: "invalid" as const };
  const result = await accessData.supabase.from("cms_content_blocks").delete().eq("id", id.data);
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidateAdminCms(accessData.locale, "homepage");
  return { ok: true as const };
}

export async function saveSiteSettingsAction(formData: FormData) {
  const accessData = await access(formString(formData, "locale"), true);
  if (!accessData) return { ok: false as const, code: "unauthorized" as const };
  const booleanKeys = [
    "cod_enabled", "fragrance_sales_enabled", "online_payments_enabled",
    "maintenance_mode", "show_prices", "legal_draft_notice_enabled",
  ] as const;
  const values: Record<string, unknown> = {};
  for (const key of booleanKeys) values[key] = formString(formData, key) === "true";
  for (const key of ["brand_name_ar", "brand_name_en", "tagline_ar", "tagline_en", "contact_email", "contact_phone", "contact_address_ar", "contact_address_en", "whatsapp_number", "working_hours_ar", "working_hours_en"] as const) {
    values[key] = optionalText(formData, key);
  }
  const codFee = parsePiasters(formString(formData, "cod_fee_piasters") || "0");
  const thresholdText = formString(formData, "free_shipping_threshold_piasters");
  const freeShippingThreshold = thresholdText ? parsePiasters(thresholdText) : null;
  if (codFee === null || (thresholdText && freeShippingThreshold === null)) {
    return { ok: false as const, code: "invalid" as const };
  }
  values.cod_fee_piasters = codFee.toString();
  values.free_shipping_threshold_piasters = freeShippingThreshold?.toString() ?? null;
  const result = await accessData.supabase.from("site_settings").update(values).eq("id", 1);
  if (result.error) return { ok: false as const, code: "unavailable" as const };
  revalidateAdminCms(accessData.locale, "settings");
  return { ok: true as const };
}
