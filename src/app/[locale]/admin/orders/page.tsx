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
  const result = await access.supabase
    .from("orders")
    .select("id, order_number, customer_name, status, payment_status, shipment_status, total_piasters, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (result.error) return <p className="admin-form-message admin-form-message--error" role="alert">Unable to load orders.</p>;
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>Orders</h1><p>Search and inspect recorded orders.</p></header>
    {result.data.length === 0 ? <p className="admin-empty-state">No orders have been recorded yet.</p> :
      <ul className="admin-resource-list">{result.data.map((order) => <li className="admin-resource-card" key={order.id}><Link href={`/admin/orders/${order.id}`}><strong>{order.order_number}</strong><span>{order.customer_name}</span><span>{order.status}</span></Link></li>)}</ul>}
  </section>;
}
