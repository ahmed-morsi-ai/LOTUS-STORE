import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { AdminLocale, AdminRole } from "@/lib/auth/admin";

type AdminNavigationItem = Readonly<{
  label: string;
  phase: "8B" | "8C" | "8D" | "8E";
  roles: readonly AdminRole[];
}>;

const catalogRoles: readonly AdminRole[] = ["owner", "catalog_manager"];
const orderRoles: readonly AdminRole[] = [
  "owner",
  "fulfillment_operator",
  "support",
];
const waitlistRoles: readonly AdminRole[] = ["owner", "support"];
const ownerRole: readonly AdminRole[] = ["owner"];

const upcomingItems: readonly AdminNavigationItem[] = [
  { label: "mediaLibrary", phase: "8B", roles: catalogRoles },
  { label: "categories", phase: "8B", roles: catalogRoles },
  { label: "collections", phase: "8B", roles: catalogRoles },
  { label: "products", phase: "8B", roles: catalogRoles },
  { label: "orders", phase: "8C", roles: orderRoles },
  { label: "homepageBuilder", phase: "8D", roles: catalogRoles },
  { label: "pages", phase: "8D", roles: catalogRoles },
  { label: "faqTrustPillars", phase: "8D", roles: catalogRoles },
  { label: "navigation", phase: "8D", roles: catalogRoles },
  { label: "settings", phase: "8D", roles: ownerRole },
  { label: "shipping", phase: "8D", roles: ownerRole },
  { label: "discounts", phase: "8D", roles: catalogRoles },
  { label: "expenses", phase: "8E", roles: ownerRole },
  { label: "waitlist", phase: "8E", roles: waitlistRoles },
  { label: "auditLogs", phase: "8E", roles: ownerRole },
  { label: "teamRoles", phase: "8E", roles: ownerRole },
];

function NavigationItems({
  role,
  translate,
}: Readonly<{
  role: AdminRole;
  translate: (key: string) => string;
}>) {
  return (
    <ul className="admin-navigation__list">
      <li>
        <Link
          className="admin-navigation__link"
          href="/admin"
          aria-current="page"
        >
          {translate("overview")}
        </Link>
      </li>
      {upcomingItems
        .filter((item) => item.roles.includes(role))
        .map((item) => (
          <li key={item.label}>
            <span
              className="admin-navigation__disabled"
              aria-disabled="true"
            >
              <span>{translate(item.label)}</span>
              <span className="admin-navigation__phase">
                {item.phase}
              </span>
            </span>
          </li>
        ))}
    </ul>
  );
}

export async function AdminShell({
  children,
  locale,
  role,
}: Readonly<{
  children: ReactNode;
  locale: AdminLocale;
  role: AdminRole;
}>) {
  const translate = await getTranslations({
    locale,
    namespace: "Admin",
  });
  const otherLocale = locale === "ar" ? "en" : "ar";

  return (
    <div className="admin-workspace">
      <a className="admin-skip-link" href="#admin-main">
        {translate("skipToContent")}
      </a>
      <header className="admin-topbar">
        <Link className="admin-brand" href="/admin">
          LOTUS <span>{translate("workspace")}</span>
        </Link>
        <div className="admin-topbar__identity">
          <span className="admin-role-badge">
            {translate(`role_${role}`)}
          </span>
          <Link className="admin-language-switch" href="/admin" locale={otherLocale}>
            {translate("switchLanguage")}
          </Link>
        </div>
      </header>
      <div className="admin-layout">
        <aside className="admin-sidebar" aria-label={translate("navigationLabel")}>
          <nav aria-label={translate("navigationLabel")}>
            <NavigationItems role={role} translate={translate} />
          </nav>
        </aside>
        <details className="admin-mobile-navigation">
          <summary>{translate("navigationLabel")}</summary>
          <nav aria-label={translate("navigationLabel")}>
            <NavigationItems role={role} translate={translate} />
          </nav>
        </details>
        <main className="admin-main" id="admin-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
