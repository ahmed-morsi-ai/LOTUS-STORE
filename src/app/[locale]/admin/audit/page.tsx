import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { AuditWorkspace } from "@/components/admin/operations-workspaces";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadAuditLogs } from "@/modules/admin/operations-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

type Props = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ action?: string; target_type?: string; page?: string }>;
}>;

export default async function AdminAuditPage({ params, searchParams }: Props) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const search = await searchParams;
  const action = typeof search.action === "string" ? search.action.slice(0, 120) : "";
  const targetType = typeof search.target_type === "string" ? search.target_type.slice(0, 120) : "";
  const page = /^\d{1,4}$/.test(search.page ?? "") ? Number(search.page) : 0;
  const [result, t] = await Promise.all([
    loadAuditLogs(access.supabase, { action, targetType, page }),
    getTranslations({ locale: access.locale, namespace: "Admin.Operations" }),
  ]);
  if (result.status === "error") return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  return <AuditWorkspace locale={access.locale} items={result.items} action={action} targetType={targetType} page={page} hasMore={result.hasMore}/>;
}
