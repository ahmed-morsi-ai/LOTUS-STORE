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
