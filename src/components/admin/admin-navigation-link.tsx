"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Link } from "@/i18n/navigation";

export function AdminNavigationLink({
  href,
  children,
}: Readonly<{
  href:
    | "/admin"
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
  children: ReactNode;
}>) {
  const pathname = usePathname();
  const routePath = pathname.replace(/^\/(?:ar|en)(?=\/|$)/, "") || "/";
  const active = href === "/admin"
    ? routePath === href
    : routePath === href || routePath.startsWith(`${href}/`);

  return (
    <Link
      className="admin-navigation__link"
      href={href}
      aria-current={active ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
