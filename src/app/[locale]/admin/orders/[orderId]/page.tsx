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
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>{order.data.order_number}</h1><p>{order.data.status}</p></header>
    <article className="admin-form-card"><h2>Customer</h2><p>{order.data.customer_name}</p><p>{order.data.customer_phone}</p><p>{order.data.customer_email ?? ""}</p></article>
    <article className="admin-form-card"><h2>Items</h2><ul>{items.data?.map((item) => <li key={item.id}>{item.product_name_en_snapshot} — {item.quantity}</li>)}</ul></article>
    <article className="admin-form-card"><h2>Status timeline</h2><ul>{timeline.data?.map((item, index) => <li key={`${item.created_at}:${index}`}>{item.from_status ?? "start"} → {item.to_status}</li>)}</ul></article>
    {["owner", "fulfillment_operator"].includes(access.role) && <OrderShipmentControls
      locale={locale}
      orderId={orderId}
      deliveryId={shipment.data?.external_delivery_id ?? null}
      trackingNumber={shipment.data?.tracking_number ?? null}
    />}
  </section>;
}
