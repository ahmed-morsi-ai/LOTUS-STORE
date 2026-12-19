import { getTranslations } from "next-intl/server";
import type { AdminLocale } from "@/lib/auth/admin";

export async function AdminConfigurationNotice({
  locale,
}: Readonly<{ locale: AdminLocale }>) {
  const translate = await getTranslations({
    locale,
    namespace: "Admin",
  });

  return (
    <main className="admin-access-state" role="status">
      <h1>{translate("configurationRequiredTitle")}</h1>
      <p>{translate("configurationRequiredDescription")}</p>
    </main>
  );
}
