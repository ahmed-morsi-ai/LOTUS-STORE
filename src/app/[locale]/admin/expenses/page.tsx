import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { ExpensesWorkspace } from "@/components/admin/operations-workspaces";
import { requireAdminRole } from "@/lib/auth/admin";
import { loadExpenses } from "@/modules/admin/operations-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

type Props = Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
}>;

export default async function AdminExpensesPage({ params, searchParams }: Props) {
  const locale = parseLocale((await params).locale);
  if (!locale) notFound();
  const access = await requireAdminRole(["owner"], locale);
  if (access.status === "not_configured") return <AdminConfigurationNotice locale={access.locale}/>;
  const search = await searchParams;
  const page = /^\d{1,4}$/.test(search.page ?? "") && Number(search.page) <= 1000 ? Number(search.page) : 0;
  const result = await loadExpenses(access.supabase, page);
  const t = await getTranslations({ locale: access.locale, namespace: "Admin.Operations" });
  if (result.status === "error") return <p className="admin-form-message admin-form-message--error" role="alert">{t("loadFailed")}</p>;
  return <ExpensesWorkspace locale={access.locale} items={result.items} totalPiasters={result.totalPiasters} page={page} hasMore={result.hasMore}/>;
}
