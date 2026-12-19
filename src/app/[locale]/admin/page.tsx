import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import {
  adminRoleSchema,
  requireAdminRole,
} from "@/lib/auth/admin";
import {
  createAdminOverview,
  formatOverviewCount,
  formatOverviewMoney,
  formatOverviewRate,
} from "@/modules/admin/overview";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type AdminPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

const orderGroups = [
  ["pending", "pendingGroup"],
  ["inProgress", "inProgressGroup"],
  ["shipped", "shippedGroup"],
  ["delivered", "deliveredGroup"],
  ["cancelledReturned", "cancelledReturnedGroup"],
] as const;

export default async function AdminOverviewPage({
  params,
}: AdminPageProps) {
  const { locale: localeValue } = await params;
  const locale = parseLocale(localeValue);
  if (!locale) {
    notFound();
  }
  const access = await requireAdminRole(adminRoleSchema.options, locale);
  if (access.status === "not_configured") {
    return <AdminConfigurationNotice locale={access.locale} />;
  }

  const translate = await getTranslations({
    locale: access.locale,
    namespace: "Admin",
  });
  const overview = await createAdminOverview({
    role: access.role,
    supabase: access.supabase,
  });
  const readyOrders =
    overview.orders?.status === "ready" ? overview.orders.data : null;

  return (
    <div className="admin-overview">
      <header className="admin-page-heading">
        <p className="admin-eyebrow">{translate("workspace")}</p>
        <h1>{translate("overviewTitle")}</h1>
        <p>{translate("overviewDescription")}</p>
      </header>

      {overview.orders && (
        <section className="admin-panel" aria-labelledby="admin-orders-heading">
          <div className="admin-panel__heading">
            <h2 id="admin-orders-heading">{translate("ordersTitle")}</h2>
            {readyOrders && (
              <span className="admin-panel__total">
                {translate("totalOrders")}:{" "}
                {formatOverviewCount(readyOrders.totalCount, access.locale)}
              </span>
            )}
          </div>
          {overview.orders.status === "error" ? (
            <p className="admin-state admin-state--error" role="status">
              {translate("queryError")}
            </p>
          ) : readyOrders?.totalCount === 0 ? (
            <p className="admin-state">{translate("ordersEmpty")}</p>
          ) : (
            <>
              <dl className="admin-metric-grid">
                {orderGroups.map(([key, label]) => {
                  const group = readyOrders?.groups[key];
                  if (!group) {
                    return null;
                  }
                  return (
                    <div className="admin-metric-card" key={key}>
                      <dt>{translate(label)}</dt>
                      <dd>{formatOverviewCount(group.count, access.locale)}</dd>
                      {group.totalPiasters !== null && (
                        <dd className="admin-metric-card__money">
                          {formatOverviewMoney(
                            group.totalPiasters,
                            access.locale,
                          )}
                        </dd>
                      )}
                    </div>
                  );
                })}
              </dl>
              <dl className="admin-rate-grid">
                <div>
                  <dt>{translate("deliveryRate")}</dt>
                  <dd>
                    {readyOrders?.totalCount === 0
                      ? translate("finalizedOrdersEmpty")
                      : formatOverviewRate(
                          readyOrders?.deliveryRate ?? null,
                          access.locale,
                        )}
                  </dd>
                </div>
                <div>
                  <dt>{translate("refusalReturnRate")}</dt>
                  <dd>
                    {formatOverviewRate(
                      readyOrders?.refusalReturnRate ?? null,
                      access.locale,
                    )}
                  </dd>
                </div>
              </dl>
            </>
          )}
        </section>
      )}

      {overview.inventory && (
        <section
          className="admin-panel"
          aria-labelledby="admin-inventory-heading"
        >
          <h2 id="admin-inventory-heading">{translate("inventoryTitle")}</h2>
          {overview.inventory.status === "error" ? (
            <p className="admin-state admin-state--error" role="status">
              {translate("queryError")}
            </p>
          ) : overview.inventory.data.length === 0 ? (
            <p className="admin-state">{translate("inventoryEmpty")}</p>
          ) : (
            <ul className="admin-alert-list">
              {overview.inventory.data.map((item) => (
                <li key={item.sku}>
                  <span>{access.locale === "ar" ? item.nameAr : item.nameEn}</span>
                  <span>{item.sku}</span>
                  <strong>
                    {translate("availableUnitsCount", {
                      count: formatOverviewCount(0, access.locale),
                    })}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {overview.waitlist && (
        <section className="admin-panel" aria-labelledby="admin-waitlist-heading">
          <h2 id="admin-waitlist-heading">{translate("waitlistTitle")}</h2>
          {overview.waitlist.status === "error" ? (
            <p className="admin-state admin-state--error" role="status">
              {translate("queryError")}
            </p>
          ) : overview.waitlist.data === 0 ? (
            <p className="admin-state">{translate("waitlistEmpty")}</p>
          ) : (
            <p className="admin-count">
              <span>{translate("waitlistCount")}</span>
              <strong>
                {formatOverviewCount(overview.waitlist.data, access.locale)}
              </strong>
            </p>
          )}
        </section>
      )}

      {access.role === "owner" && overview.financial && (
        <section
          className="admin-panel admin-panel--financial"
          aria-labelledby="admin-financial-heading"
        >
          <h2 id="admin-financial-heading">{translate("financialTitle")}</h2>
          <p className="admin-panel__description">
            {translate("financialDescription")}
          </p>
          {overview.financial.status === "error" ? (
            <p className="admin-state admin-state--error" role="status">
              {translate("financialQueryError")}
            </p>
          ) : (
            <>
              <dl className="admin-financial-grid">
                <div>
                  <dt>{translate("deliveredRevenue")}</dt>
                  <dd>
                    {formatOverviewMoney(
                      overview.financial.data.deliveredRevenuePiasters,
                      access.locale,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{translate("estimatedProductCosts")}</dt>
                  <dd>
                    {overview.financial.data.productCostsPiasters === null
                      ? "—"
                      : formatOverviewMoney(
                          overview.financial.data.productCostsPiasters,
                          access.locale,
                        )}
                  </dd>
                </div>
                <div>
                  <dt>{translate("recordedExpenses")}</dt>
                  <dd>
                    {formatOverviewMoney(
                      overview.financial.data.expensesPiasters,
                      access.locale,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{translate("contributionAfterCosts")}</dt>
                  <dd>
                    {overview.financial.data.contributionAfterCostsPiasters ===
                    null
                      ? "—"
                      : formatOverviewMoney(
                          overview.financial.data
                            .contributionAfterCostsPiasters,
                          access.locale,
                        )}
                  </dd>
                </div>
                <div>
                  <dt>{translate("balanceAfterExpenses")}</dt>
                  <dd>
                    {overview.financial.data.balanceAfterExpensesPiasters ===
                    null
                      ? "—"
                      : formatOverviewMoney(
                          overview.financial.data.balanceAfterExpensesPiasters,
                          access.locale,
                        )}
                  </dd>
                </div>
              </dl>
              {(overview.financial.data.missingItemCount > 0 ||
                overview.financial.data.missingOrderCount > 0) && (
                <p className="admin-state admin-state--warning" role="status">
                  {translate("missingCostsWarning", {
                    items: formatOverviewCount(
                      overview.financial.data.missingItemCount,
                      access.locale,
                    ),
                    orders: formatOverviewCount(
                      overview.financial.data.missingOrderCount,
                      access.locale,
                    ),
                  })}
                </p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
