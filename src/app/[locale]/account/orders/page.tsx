import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AccountPageShell } from "@/components/account/account-page-shell";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { formatPiasters } from "@/modules/cart/formatting";
import { requireAccountClient, loadAccountOrders } from "@/modules/account/server";

type AccountOrdersPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

const orderStatusKey = {
  pending_confirmation: "orderStatusPendingConfirmation",
  confirmed: "orderStatusConfirmed",
  processing: "orderStatusProcessing",
  shipped: "orderStatusShipped",
  delivered: "orderStatusDelivered",
  cancelled: "orderStatusCancelled",
  returned: "orderStatusReturned",
} as const;

export async function generateMetadata({
  params,
}: AccountOrdersPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({ locale, namespace: "Account" });
  return { title: translate("ordersTitle") };
}

export default async function AccountOrdersPage({
  params,
}: AccountOrdersPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const [accountTranslate, storefrontTranslate] = await Promise.all([
    getTranslations({ locale, namespace: "Account" }),
    getTranslations({ locale, namespace: "Storefront" }),
  ]);
  const title = accountTranslate("ordersTitle");

  if (!isPublicSupabaseConfigured()) {
    const authTranslate = await getTranslations({
      locale,
      namespace: "Auth",
    });
    return (
      <AccountPageShell locale={locale} title={title}>
        <p aria-live="polite" className="account-page__message" role="status">
          {authTranslate("authenticationNotConfigured")}
        </p>
      </AccountPageShell>
    );
  }

  const account = await requireAccountClient(
    locale,
    `/${locale}/account/orders`,
  );
  if (account.status !== "ready") {
    return (
      <AccountPageShell locale={locale} title={title}>
        <p aria-live="polite" className="account-page__message" role="status">
          {accountTranslate("ordersUnavailable")}
        </p>
      </AccountPageShell>
    );
  }

  const result = await loadAccountOrders(account.supabase, account.user.id);
  if (!result.ok) {
    return (
      <AccountPageShell locale={locale} title={title}>
        <p aria-live="polite" className="account-page__message" role="status">
          {accountTranslate("ordersUnavailable")}
        </p>
      </AccountPageShell>
    );
  }

  return (
    <AccountPageShell locale={locale} title={title}>
      {result.orders.length === 0 ? (
        <p className="account-page__message" role="status">
          {accountTranslate("ordersEmpty")}
        </p>
      ) : (
        <ul className="account-order-list">
          {result.orders.map((order) => (
            <li className="account-order-card" key={order.id}>
              <Link
                className="account-order-card__link"
                href={`/account/orders/${order.order_number}`}
              >
                <h2>{order.order_number}</h2>
              </Link>
              <p>
                {accountTranslate("placedAt")}:{" "}
                {new Intl.DateTimeFormat(
                  locale === "ar" ? "ar-EG" : "en-EG",
                  { dateStyle: "medium" },
                ).format(new Date(order.created_at))}
              </p>
              <p>
                {storefrontTranslate("orderStatusLabel")}:{" "}
                {storefrontTranslate(orderStatusKey[order.status])}
              </p>
              <p>
                {accountTranslate("total")}:{" "}
                {formatPiasters(order.total_piasters, locale)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </AccountPageShell>
  );
}
