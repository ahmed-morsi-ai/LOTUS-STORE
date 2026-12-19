import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { MediaLibraryManager } from "@/components/admin/media-library-manager";
import { requireAdminRole } from "@/lib/auth/admin";
import { listMediaAssets } from "@/modules/admin/media-data";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type AdminMediaPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export default async function AdminMediaPage({
  params,
}: AdminMediaPageProps) {
  const { locale: localeValue } = await params;
  const locale = parseLocale(localeValue);
  if (!locale) {
    notFound();
  }
  const access = await requireAdminRole(
    ["owner", "catalog_manager"],
    locale,
  );
  if (access.status === "not_configured") {
    return <AdminConfigurationNotice locale={access.locale} />;
  }
  const translate = await getTranslations({
    locale: access.locale,
    namespace: "Admin.Media",
  });
  const result = await listMediaAssets(access.supabase, {
    locale: access.locale,
    query: "",
    mimeType: null,
    page: 0,
  });

  return (
    <section className="admin-resource-page">
      <header className="admin-page-heading">
        <h1>{translate("title")}</h1>
        <p>{translate("description")}</p>
      </header>
      {result.status === "error" ? (
        <p className="admin-form-message admin-form-message--error" role="alert">
          {translate("loadFailed")}
        </p>
      ) : (
        <MediaLibraryManager
          locale={access.locale}
          initialAssets={result.assets}
          initialHasMore={result.hasMore}
        />
      )}
    </section>
  );
}
