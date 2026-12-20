import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { ShippingWorkspace } from "@/components/admin/operations-workspaces";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadShipping } from "@/modules/admin/operations-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

export default async function AdminShippingPage({ params }: Readonly<{ params: Promise<{ locale: string }> }>) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const [result, t] = await Promise.all([
    loadShipping(access.supabase),
    getTranslations({ locale: access.locale, namespace: "Admin.Operations" }),
  ]);
  if (result.status === "error") return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  const bostaConfigured = Boolean(process.env.BOSTA_API_KEY);
  return <ShippingWorkspace
    locale={access.locale}
    zones={result.zones}
    mappings={result.mappings}
    bostaConfigured={bostaConfigured}
    demoMode={process.env.BOSTA_DEMO_MODE === "true" || !bostaConfigured}
    pickupConfigured={Boolean(process.env.BOSTA_PICKUP_LOCATION_ID)}
    webhookConfigured={Boolean(process.env.BOSTA_WEBHOOK_SECRET)}
  />;
}
