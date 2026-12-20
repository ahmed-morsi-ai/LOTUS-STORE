import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { HomepageCmsManager } from "@/components/admin/cms-admin-workspaces";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadCmsHomepage } from "@/modules/admin/cms-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

export default async function AdminHomepagePage({ params }: Readonly<{ params: Promise<{ locale: string }> }>) {
  const localeValue = (await params).locale;
  const locale = parseLocale(localeValue);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner", "catalog_manager"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const [result, t] = await Promise.all([
    loadCmsHomepage(access.supabase),
    getTranslations({ locale: access.locale, namespace: "Admin.CMS" }),
  ]);
  if (result.status === "error") return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  return <HomepageCmsManager locale={access.locale} initialSections={result.sections} initialBlocks={result.blocks as never}/>;
}
