import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { requireAdminRole } from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";
import { loadAdminProductList } from "@/modules/admin/products-data";
import { productListQuerySchema } from "@/modules/admin/product-contract";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type ProductsPageProps = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function productHref(productId: string) {
  return `/admin/products/${productId}`;
}

function productsPageHref(
  query: {
    query: string;
    productType: "fashion" | "fragrance" | null;
    status: "draft" | "published" | "archived" | null;
    categoryId: string | null;
  },
  page: number,
) {
  const params = new URLSearchParams();
  if (query.query) params.set("q", query.query);
  if (query.productType) params.set("type", query.productType);
  if (query.status) params.set("status", query.status);
  if (query.categoryId) params.set("category", query.categoryId);
  params.set("page", String(page));
  return `/admin/products?${params.toString()}`;
}

export default async function AdminProductsPage({
  params,
  searchParams,
}: ProductsPageProps) {
  const [{ locale: localeValue }, queryParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const locale = parseLocale(localeValue);
  if (!locale) {
    notFound();
  }
  const access = await requireAdminRole(["owner", "catalog_manager"], locale);
  if (access.status === "not_configured") {
    return <AdminConfigurationNotice locale={access.locale} />;
  }

  const query = productListQuerySchema.safeParse({
    query: firstValue(queryParams.q) ?? "",
    productType: firstValue(queryParams.type) || null,
    status: firstValue(queryParams.status) || null,
    categoryId: firstValue(queryParams.category) || null,
    page: Number(firstValue(queryParams.page) ?? "0"),
  });
  const translate = await getTranslations({
    locale: access.locale,
    namespace: "Admin.Products",
  });
  const result = query.success
    ? await loadAdminProductList(access.supabase, query.data)
    : { status: "error" as const };
  const hasFilters =
    query.success &&
    Boolean(
      query.data.query ||
        query.data.productType ||
        query.data.status ||
        query.data.categoryId,
    );

  return (
    <section className="admin-resource-page">
      <header className="admin-page-heading admin-product-page-heading">
        <div>
          <h1>{translate("title")}</h1>
          <p>{translate("description")}</p>
        </div>
        <div className="admin-product-page-heading__actions">
          <Link className="admin-button admin-button--secondary" href="/admin/products/ai">
            {translate("createWithAI")}
          </Link>
          <Link className="admin-button" href="/admin/products/new">
            {translate("createProduct")}
          </Link>
        </div>
      </header>

      <form
        className="admin-product-filters"
        method="get"
        action={`/${access.locale}/admin/products`}
      >
        <label>
          {translate("search")}
          <input
            type="search"
            name="q"
            defaultValue={query.success ? query.data.query : firstValue(queryParams.q)}
            maxLength={80}
          />
        </label>
        <label>
          {translate("productType")}
          <select
            name="type"
            defaultValue={query.success ? query.data.productType ?? "" : ""}
          >
            <option value="">{translate("allTypes")}</option>
            <option value="fashion">{translate("fashion")}</option>
            <option value="fragrance">{translate("fragrance")}</option>
          </select>
        </label>
        <label>
          {translate("status")}
          <select
            name="status"
            defaultValue={query.success ? query.data.status ?? "" : ""}
          >
            <option value="">{translate("allStatuses")}</option>
            <option value="draft">{translate("draft")}</option>
            <option value="published">{translate("published")}</option>
            <option value="archived">{translate("archived")}</option>
          </select>
        </label>
        <label>
          {translate("category")}
          <select
            name="category"
            defaultValue={query.success ? query.data.categoryId ?? "" : ""}
          >
            <option value="">{translate("allCategories")}</option>
            {result.status === "ready" &&
              result.categories.map((category) => (
                <option value={category.id} key={category.id}>
                  {access.locale === "ar" ? category.name_ar : category.name_en}
                </option>
              ))}
          </select>
        </label>
        <button className="admin-button" type="submit">
          {translate("applyFilters")}
        </button>
      </form>

      {result.status === "error" ? (
        <p className="admin-form-message admin-form-message--error" role="alert">
          {translate("loadFailed")}
        </p>
      ) : result.items.length === 0 ? (
        <p className="admin-empty-state">
          {translate(hasFilters ? "emptyFiltered" : "empty")}
        </p>
      ) : (
        <div className="admin-product-list">
          {result.items.map((product) => (
            <article className="admin-product-row" key={product.id}>
              <div>
                <h2>
                  <Link href={productHref(product.id)}>
                    {access.locale === "ar" ? product.name_ar : product.name_en}
                  </Link>
                </h2>
                <p>{product.slug}</p>
              </div>
              <dl>
                <div>
                  <dt>{translate("productType")}</dt>
                  <dd>{translate(product.product_type)}</dd>
                </div>
                <div>
                  <dt>{translate("status")}</dt>
                  <dd>{translate(product.status)}</dd>
                </div>
                {product.product_type === "fragrance" && (
                  <div>
                    <dt>{translate("complianceStatus")}</dt>
                    <dd>{translate(`compliance_${product.complianceStatus}`)}</dd>
                  </div>
                )}
              </dl>
            </article>
          ))}
        </div>
      )}
      {query.success &&
        result.status === "ready" &&
        (query.data.page > 0 || result.hasMore) && (
          <nav className="admin-product-pagination" aria-label={translate("pagination")}>
            {query.data.page > 0 && (
              <Link
                className="admin-button admin-button--secondary"
                href={productsPageHref(query.data, query.data.page - 1)}
              >
                {translate("previousPage")}
              </Link>
            )}
            <span>{translate("pageNumber", { page: query.data.page + 1 })}</span>
            {result.hasMore && (
              <Link
                className="admin-button admin-button--secondary"
                href={productsPageHref(query.data, query.data.page + 1)}
              >
                {translate("nextPage")}
              </Link>
            )}
          </nav>
        )}
    </section>
  );
}
