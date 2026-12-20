import "server-only";

import { revalidatePath } from "next/cache";
import type { AdminLocale } from "@/lib/auth/admin";

export type AdminCatalogSection = "media" | "categories" | "collections";

export function revalidateAdminCatalog(
  locale: AdminLocale,
  section: AdminCatalogSection,
) {
  revalidatePath(`/${locale}/admin/${section}`, "page");
  revalidatePath(`/${locale}/admin`, "page");
  revalidatePath(`/${locale}`, "layout");
}

export function revalidateAdminProducts(
  locale: AdminLocale,
  productSlug?: string,
) {
  revalidatePath(`/${locale}/admin/products`, "page");
  revalidatePath(`/${locale}/admin`, "page");
  revalidatePath(`/${locale}/shop`, "page");
  revalidatePath(`/${locale}/search`, "page");
  revalidatePath(`/${locale}/products/[slug]`, "page");
  revalidatePath(`/${locale}/categories/[slug]`, "page");
  revalidatePath(`/${locale}/collections/[slug]`, "page");
  revalidatePath(`/${locale}`, "page");
  if (productSlug) {
    revalidatePath(`/${locale}/products/${productSlug}`);
  }
}

export function revalidateAdminCms(
  locale: AdminLocale,
  section: "homepage" | "pages" | "faq" | "navigation" | "settings",
) {
  revalidatePath(`/${locale}/admin/${section}`, "page");
  revalidatePath(`/${locale}/admin`, "page");
  revalidatePath(`/${locale}`, "layout");
  revalidatePath(`/${locale}/about`, "page");
  revalidatePath(`/${locale}/faq`, "page");
  revalidatePath(`/${locale}/contact`, "page");
  revalidatePath(`/${locale}/size-guide`, "page");
  revalidatePath(`/${locale}/pages/[slug]`, "page");
  revalidatePath(`/${locale}/policies/[slug]`, "page");
}
