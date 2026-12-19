import { getTranslations } from "next-intl/server";

export default async function Forbidden() {
  const translate = await getTranslations("Admin");

  return (
    <main className="admin-access-state" role="alert">
      <h1>{translate("forbiddenTitle")}</h1>
      <p>{translate("forbiddenDescription")}</p>
    </main>
  );
}
