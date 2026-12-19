import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { ProductManager } from "@/components/admin/product-manager";
import { requireAdminRole } from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type NewProductPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export default async function NewAdminProductPage({
  params,
}: NewProductPageProps) {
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
    namespace: "Admin.Products",
  });

  return (
    <section className="admin-resource-page">
      <header className="admin-page-heading">
        <h1>{translate("createProduct")}</h1>
      </header>
      <ProductManager locale={access.locale} />
    </section>
  );
}
