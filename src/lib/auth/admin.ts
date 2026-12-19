import "server-only";

import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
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

type VerifiedAdminIdentity =
  | Readonly<{ status: "not_configured" }>
  | Readonly<{
      status: "unauthenticated";
      supabase: AdminSupabaseClient;
    }>
  | Readonly<{
      status: "verified";
      supabase: AdminSupabaseClient;
      userId: string;
      role: AdminRole | null;
    }>;

const getVerifiedAdminIdentity = cache(
  async (): Promise<VerifiedAdminIdentity> => {
    if (!isPublicSupabaseConfigured()) {
      return { status: "not_configured" };
    }

    const supabase = await createClient();
    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    if (authError?.name !== "AuthSessionMissingError" && authError) {
      console.error("Admin identity verification failed", authError);
      throw new Error("Unable to verify admin identity");
    }

    if (!authData.user) {
      return { status: "unauthenticated", supabase };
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

    const parsedRole = adminRoleSchema.safeParse(roleRow?.role);
    return {
      status: "verified",
      supabase,
      userId: authData.user.id,
      role: parsedRole.success ? parsedRole.data : null,
    };
  },
);

export async function requireAdminRole(
  allowedRoles: readonly AdminRole[],
  localeValue: unknown,
): Promise<AdminAccess> {
  const locale = parseLocale(localeValue);
  if (!locale) {
    redirect("/ar");
  }

  const identity = await getVerifiedAdminIdentity();
  if (identity.status === "not_configured") {
    return { status: "not_configured", locale };
  }

  if (identity.status === "unauthenticated") {
    const nextPath = safeNextPath(
      `/${locale}/admin`,
      `/${locale}/admin`,
    );
    redirect(
      `/${locale}/auth/login?next=${encodeURIComponent(nextPath)}`,
    );
  }

  if (!identity.role || !allowedRoles.includes(identity.role)) {
    forbidden();
  }

  return {
    status: "authorized",
    locale,
    role: identity.role,
    userId: identity.userId,
    supabase: identity.supabase,
  };
}
