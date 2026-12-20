import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { TeamRolesWorkspace } from "@/components/admin/operations-workspaces";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadTeamRoles } from "@/modules/admin/operations-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

export default async function AdminRolesPage({ params }: Readonly<{ params: Promise<{ locale: string }> }>) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const [result, t] = await Promise.all([
    loadTeamRoles(access.supabase),
    getTranslations({ locale: access.locale, namespace: "Admin.Operations" }),
  ]);
  if (result.status === "error") return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  return <TeamRolesWorkspace locale={access.locale} items={result.items} ownerCount={result.ownerCount} userId={access.userId}/>;
}
