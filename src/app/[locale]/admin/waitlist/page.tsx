import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { WaitlistWorkspace } from "@/components/admin/operations-workspaces";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadWaitlist } from "@/modules/admin/operations-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

type Props = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; locale_filter?: string; page?: string }>;
}>;

export default async function AdminWaitlistPage({ params, searchParams }: Props) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner", "support"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const search = await searchParams;
  const query = typeof search.q === "string" ? search.q.slice(0, 120) : "";
  const filterLocale = search.locale_filter === "ar" || search.locale_filter === "en" ? search.locale_filter : "";
  const page = /^\d{1,4}$/.test(search.page ?? "") ? Number(search.page) : 0;
  const [result, t] = await Promise.all([
    loadWaitlist(access.supabase, { query, locale: filterLocale, page }),
    getTranslations({ locale: access.locale, namespace: "Admin.Operations" }),
  ]);
  if (result.status === "error") return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  return <WaitlistWorkspace locale={access.locale} items={result.items} query={query} filterLocale={filterLocale} page={page} count={result.count} hasMore={result.hasMore}/>;
}
