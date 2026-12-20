import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { requireAdminRole } from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";
import { OrderShipmentControls } from "@/components/admin/order-shipment-controls";

export const dynamic = "force-dynamic";

export default async function AdminOrderDetailPage({ params }: Readonly<{ params: Promise<{ locale: string; orderId: string }> }>) {
  const { locale: localeValue, orderId } = await params;
  const locale = parseLocale(localeValue);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner", "fulfillment_operator", "support"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const [order, items, shipment, timeline] = await Promise.all([
    access.supabase.from("orders").select("*").eq("id", orderId).maybeSingle(),
    access.supabase.from("order_items").select("*").eq("order_id", orderId),
    access.supabase.from("shipments").select("*").eq("order_id", orderId).maybeSingle(),
    access.supabase.from("order_status_history").select("from_status, to_status, reason, created_at").eq("order_id", orderId).order("created_at", { ascending: true }),
  ]);
  if (order.error || !order.data) notFound();
  const t = await getTranslations({ locale: access.locale, namespace: "Admin.Operations" });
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
  const detailsFailed = items.error || shipment.error || timeline.error;
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{order.data.order_number}</h1><p>{statusLabel(order.data.status)}</p></header>
    {detailsFailed && <p className="admin-form-message admin-form-message--error" role="alert">{t("orderDetailsLoadFailed")}</p>}
    <article className="admin-form-card"><h2>{t("customerSection")}</h2><p>{order.data.customer_name}</p><p dir="ltr">{order.data.customer_phone}</p>{order.data.customer_email && <p dir="ltr">{order.data.customer_email}</p>}</article>
    <article className="admin-form-card"><h2>{t("itemsSection")}</h2>
      {items.error ? null : items.data?.length ? <ul>{items.data.map((item) => <li key={item.id}><bdi>{locale === "ar" ? item.product_name_ar_snapshot : item.product_name_en_snapshot}</bdi> — {item.quantity}</li>)}</ul> : <p className="admin-empty-state">{t("orderItemsEmpty")}</p>}
    </article>
    <article className="admin-form-card"><h2>{t("statusTimeline")}</h2>
      {timeline.error ? null : timeline.data?.length ? <ul>{timeline.data.map((item, index) => <li key={`${item.created_at}:${index}`}>{item.from_status ? statusLabel(item.from_status) : t("orderStart")} → {statusLabel(item.to_status)}</li>)}</ul> : <p className="admin-empty-state">{t("orderHistoryEmpty")}</p>}
    </article>
    {!shipment.error && ["owner", "fulfillment_operator"].includes(access.role) && <OrderShipmentControls
      locale={locale}
      orderId={orderId}
      deliveryId={shipment.data?.external_delivery_id ?? null}
      trackingNumber={shipment.data?.tracking_number ?? null}
    />}
  </section>;
}
