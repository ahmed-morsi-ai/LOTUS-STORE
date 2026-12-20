import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { requireAdminRole } from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

export default async function AdminShippingPage({ params }: Readonly<{ params: Promise<{ locale: string }> }>) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const result = await access.supabase.from("shipping_zones").select("id, governorate_code, name_ar, name_en, fee_piasters, is_active").order("governorate_code");
  const bostaConfigured = Boolean(process.env.BOSTA_API_KEY);
  const demoMode = process.env.BOSTA_DEMO_MODE === "true" || !bostaConfigured;
  return <section className="admin-resource-page"><header className="admin-page-heading"><h1>Shipping</h1><p>Shipping zones and Bosta carrier status.</p></header>
    <article className="admin-form-card"><h2>Bosta configuration</h2><dl><div><dt>API key</dt><dd>{bostaConfigured ? "Configured" : "Missing"}</dd></div><div><dt>Demo mode</dt><dd>{demoMode ? "Enabled" : "Disabled"}</dd></div><div><dt>Pickup location</dt><dd>{process.env.BOSTA_PICKUP_LOCATION_ID ? "Configured" : "Missing"}</dd></div><div><dt>Webhook secret</dt><dd>{process.env.BOSTA_WEBHOOK_SECRET ? "Configured" : "Missing"}</dd></div></dl></article>
    {result.error ? <p className="admin-form-message admin-form-message--error" role="alert">Unable to load shipping zones.</p> : <article className="admin-form-card"><h2>Shipping zones</h2>{result.data.length === 0 ? <p className="admin-empty-state">No shipping zones are configured.</p> : <ul>{result.data.map((zone) => <li key={zone.id}><strong>{zone.governorate_code}</strong> — {zone.name_en} — {String(zone.fee_piasters)} piasters — {zone.is_active ? "Active" : "Inactive"}</li>)}</ul>}</article>}
  </section>;
}
