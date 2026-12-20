import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AdminNavigationLink } from "@/components/admin/admin-navigation-link";
import type { AdminLocale, AdminRole } from "@/lib/auth/admin";

type AdminRoute =
  | "/admin/media"
  | "/admin/categories"
  | "/admin/collections"
  | "/admin/products"
  | "/admin/homepage"
  | "/admin/pages"
  | "/admin/faq"
  | "/admin/navigation"
  | "/admin/settings"
  | "/admin/orders"
  | "/admin/shipping"
  | "/admin/discounts"
  | "/admin/expenses"
  | "/admin/waitlist"
  | "/admin/audit"
  | "/admin/roles";

type AdminNavigationItem = Readonly<{
  label: string;
  href: AdminRoute | null;
  phase: "8B" | "8C" | "8D" | "8E" | null;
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
  { label: "mediaLibrary", href: "/admin/media", phase: null, roles: catalogRoles },
  { label: "categories", href: "/admin/categories", phase: null, roles: catalogRoles },
  { label: "collections", href: "/admin/collections", phase: null, roles: catalogRoles },
  { label: "products", href: "/admin/products", phase: null, roles: catalogRoles },
  { label: "orders", href: "/admin/orders", phase: null, roles: orderRoles },
  { label: "homepageBuilder", href: "/admin/homepage", phase: null, roles: catalogRoles },
  { label: "pages", href: "/admin/pages", phase: null, roles: catalogRoles },
  { label: "faqTrustPillars", href: "/admin/faq", phase: null, roles: catalogRoles },
  { label: "navigation", href: "/admin/navigation", phase: null, roles: catalogRoles },
  { label: "settings", href: "/admin/settings", phase: null, roles: ownerRole },
  { label: "shipping", href: "/admin/shipping", phase: null, roles: ownerRole },
  { label: "discounts", href: "/admin/discounts", phase: null, roles: catalogRoles },
  { label: "expenses", href: "/admin/expenses", phase: null, roles: ownerRole },
  { label: "waitlist", href: "/admin/waitlist", phase: null, roles: waitlistRoles },
  { label: "auditLogs", href: "/admin/audit", phase: null, roles: ownerRole },
  { label: "teamRoles", href: "/admin/roles", phase: null, roles: ownerRole },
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
        <AdminNavigationLink href="/admin">
          {translate("overview")}
        </AdminNavigationLink>
      </li>
      {upcomingItems
        .filter((item) => item.roles.includes(role))
        .map((item) => (
          <li key={item.label}>
            {item.href !== null ? (
              <AdminNavigationLink href={item.href}>
                {translate(item.label)}
              </AdminNavigationLink>
            ) : (
              <span
                className="admin-navigation__disabled"
                aria-disabled="true"
              >
                <span>{translate(item.label)}</span>
                <span className="admin-navigation__phase">
                  {item.phase}
                </span>
              </span>
            )}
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
