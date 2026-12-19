import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { CategoryManager } from "@/components/admin/category-manager";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadAdminCategories } from "@/modules/admin/catalog-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type AdminCategoriesPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export default async function AdminCategoriesPage({
  params,
}: AdminCategoriesPageProps) {
  const { locale: localeValue } = await params;
  const locale = parseLocale(localeValue);
  if (!locale) {
    notFound();
  }
  const access = await requireAdminRole(["owner", "catalog_manager"], locale);
  if (access.status === "not_configured") {
    return <AdminConfigurationNotice locale={access.locale} />;
  }
  const translate = await getTranslations({
    locale: access.locale,
    namespace: "Admin.Categories",
  });
  const result = await loadAdminCategories(access.supabase);

  return (
    <section className="admin-resource-page">
      <header className="admin-page-heading">
        <h1>{translate("title")}</h1>
        <p>{translate("description")}</p>
      </header>
      {result.status === "error" ? (
        <p className="admin-form-message admin-form-message--error" role="alert">
          {translate("loadFailed")}
        </p>
      ) : (
        <CategoryManager
          locale={access.locale}
          categories={result.items}
        />
      )}
    </section>
  );
}
