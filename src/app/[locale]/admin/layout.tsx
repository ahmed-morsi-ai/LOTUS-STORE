import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { AdminConfigurationNotice } from "@/components/admin/admin-configuration-notice";
import { AdminShell } from "@/components/admin/admin-shell";
import {
  adminRoleSchema,
  requireAdminRole,
} from "@/lib/auth/admin";
import { parseLocale } from "@/modules/auth/redirects";

export const dynamic = "force-dynamic";

type AdminLayoutProps = Readonly<{
  children: ReactNode;
  params: Promise<{ locale: string }>;
}>;

export default async function AdminLayout({
  children,
  params,
}: AdminLayoutProps) {
  const { locale: localeValue } = await params;
  const locale = parseLocale(localeValue);
  if (!locale) {
    notFound();
  }

  const access = await requireAdminRole(
    adminRoleSchema.options,
    locale,
  );
  if (access.status === "not_configured") {
    return <AdminConfigurationNotice locale={access.locale} />;
  }

  return (
    <AdminShell locale={access.locale} role={access.role}>
      {children}
    </AdminShell>
  );
}
