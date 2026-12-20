import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { SettingsCmsManager } from "@/components/admin/cms-admin-workspaces";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadCmsSettings } from "@/modules/admin/cms-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage({ params }: Readonly<{ params: Promise<{ locale: string }> }>) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const [result, t] = await Promise.all([
    loadCmsSettings(access.supabase),
    getTranslations({ locale: access.locale, namespace: "Admin.CMS" }),
  ]);
  if (result.status === "error") return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  return <SettingsCmsManager locale={access.locale} initialSettings={result.settings as never} envLocked={process.env.HARD_LOCK_FRAGRANCE_SALES === "true"}/>;
}
