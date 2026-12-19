import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { ProductAiStudio } from "@/components/admin/product-ai-studio";
import { requireAdminRole } from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type ProductAiPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export default async function ProductAiPage({ params }: ProductAiPageProps) {
  const { locale: localeValue } = await params;
  const locale = parseLocale(localeValue);
  if (!locale) {
    notFound();
  }
  const access = await requireAdminRole(["owner", "catalog_manager"], locale);
  if (access.status === "not_configured") {
    return <AdminConfigurationNotice locale={access.locale} />;
  }

  const { data: settings, error } = await access.supabase
    .from("site_settings")
    .select("fragrance_sales_enabled")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    console.error("AI Studio fragrance setting query failed", {
      code: error.code,
    });
  }
  const fragranceLocked =
    process.env.HARD_LOCK_FRAGRANCE_SALES === "true" ||
    error !== null ||
    !settings?.fragrance_sales_enabled;

  return (
    <ProductAiStudio
      locale={access.locale}
      canEditUnitCosts={access.role === "owner"}
      fragranceLocked={fragranceLocked}
    />
  );
}
