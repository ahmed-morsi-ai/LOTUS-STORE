import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { requireAdminRole } from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage({ params }: Readonly<{ params: Promise<{ locale: string }> }>) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner", "fulfillment_operator", "support"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const [result, t] = await Promise.all([
    access.supabase
      .from("orders")
      .select("id, order_number, customer_name, status, payment_status, shipment_status, total_piasters, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    getTranslations({ locale: access.locale, namespace: "Admin.Operations" }),
  ]);
  if (result.error) return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  function statusLabel(status: string) {
    switch (status) {
      case "pending_confirmation": return t("orderStatusPendingConfirmation");
      case "confirmed": return t("orderConfirmed");
      case "processing": return t("orderProcessing");
      case "shipped": return t("orderShipped");
      case "delivered": return t("orderDelivered");
      case "cancelled": return t("orderCancelled");
      case "returned": return t("orderReturned");
      default: return t("orderStatusUnknown");
    }
  }
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{t("ordersTitle")}</h1><p>{t("ordersDescription")}</p></header>
    {result.data.length === 0 ? <p className="admin-empty-state">{t("ordersEmpty")}</p> :
      <ul className="admin-resource-list">{result.data.map((order) => <li className="admin-resource-card" key={order.id}><Link href={`/admin/orders/${order.id}`}><strong>{order.order_number}</strong><span>{order.customer_name}</span><span>{statusLabel(order.status)}</span></Link></li>)}</ul>}
  </section>;
}
