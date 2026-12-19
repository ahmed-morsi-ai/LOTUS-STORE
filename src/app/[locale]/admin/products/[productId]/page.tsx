import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { ProductManager } from "@/components/admin/product-manager";
import { requireAdminRole } from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";
import { loadOwnerVariantCosts } from "@/modules/admin/product-costs";
import {
  isFragranceSalesLocked,
  loadProductEditorData,
} from "@/modules/admin/products-data";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type ProductDetailPageProps = Readonly<{
  params: Promise<{ locale: string; productId: string }>;
}>;

export default async function AdminProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { locale: localeValue, productId } = await params;
  const locale = parseLocale(localeValue);
  if (!locale) {
    notFound();
  }
  const access = await requireAdminRole(["owner", "catalog_manager"], locale);
  if (access.status === "not_configured") {
    return <AdminConfigurationNotice locale={access.locale} />;
  }
  const result = await loadProductEditorData(access.supabase, productId);
  const translate = await getTranslations({
    locale: access.locale,
    namespace: "Admin.Products",
  });
  if (result.status !== "ready") {
    if (result.status === "missing") {
      return notFound();
    }
    return (
      <section className="admin-resource-page">
        <p className="admin-form-message admin-form-message--error" role="alert">
          {translate("loadFailed")}
        </p>
      </section>
    );
  }

  const { data } = result;
  const ownerCosts =
    access.role === "owner"
      ? await loadOwnerVariantCosts(
          access.locale,
          data.variants.map((variant) => variant.id),
        )
      : null;
  const fragranceLocked =
    data.product.product_type === "fragrance"
      ? isFragranceSalesLocked(data.fragranceSalesEnabled)
      : false;

  return (
    <section className="admin-resource-page">
      <header className="admin-page-heading">
        <h1>{translate("editProduct")}</h1>
      </header>
      <ProductManager
        locale={access.locale}
        data={data}
        fragranceLocked={fragranceLocked}
        ownerCosts={ownerCosts}
        owner={access.role === "owner"}
      />
    </section>
  );
}
