import "server-only";

import { forbidden, redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { parseLocale, safeNextPath } from "@/modules/auth/redirects";

export const adminRoleSchema = z.enum([
  "owner",
  "catalog_manager",
  "fulfillment_operator",
  "support",
]);

export type AdminRole = z.infer<typeof adminRoleSchema>;
export type AdminLocale = "ar" | "en";
export type AdminSupabaseClient = Awaited<ReturnType<typeof createClient>>;

export type AdminAccess =
  | Readonly<{
      status: "not_configured";
      locale: AdminLocale;
    }>
  | Readonly<{
      status: "authorized";
      locale: AdminLocale;
      role: AdminRole;
      userId: string;
      supabase: AdminSupabaseClient;
    }>;

export async function requireAdminRole(
  allowedRoles: readonly AdminRole[],
  localeValue: unknown,
): Promise<AdminAccess> {
  const locale = parseLocale(localeValue);
  if (!locale) {
    redirect("/ar");
  }

  if (!isPublicSupabaseConfigured()) {
    return { status: "not_configured", locale };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } =
    await supabase.auth.getUser();

  if (authError?.name !== "AuthSessionMissingError" && authError) {
    console.error("Admin identity verification failed", authError);
    throw new Error("Unable to verify admin identity");
  }

  if (!authData.user) {
    const nextPath = safeNextPath(
      `/${locale}/admin`,
      `/${locale}/admin`,
    );
    redirect(
      `/${locale}/auth/login?next=${encodeURIComponent(nextPath)}`,
    );
  }

  const { data: roleRow, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (roleError) {
    console.error("Admin role verification failed", roleError);
    throw new Error("Unable to verify admin role");
  }

  const role = adminRoleSchema.safeParse(roleRow?.role);
  if (!role.success || !allowedRoles.includes(role.data)) {
    forbidden();
  }

  return {
    status: "authorized",
    locale,
    role: role.data,
    userId: authData.user.id,
    supabase,
  };
}
