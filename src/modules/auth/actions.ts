"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  getPublicSiteOrigin,
  parseLocale,
  safeNextPath,
} from "@/modules/auth/redirects";

const localeSchema = z.enum(["ar", "en"]);
const emailSchema = z.string().trim().email().max(320);
const passwordSchema = z.string().min(8).max(128);
const signInSchema = z.object({
  locale: localeSchema,
  email: emailSchema,
  password: passwordSchema,
  next: z.string().max(2048),
});
const signUpSchema = signInSchema.extend({
  confirm_password: passwordSchema,
});
const forgotPasswordSchema = z.object({
  locale: localeSchema,
  email: emailSchema,
  next: z.string().max(2048),
});
const resetPasswordSchema = z.object({
  locale: localeSchema,
  password: passwordSchema,
  confirm_password: passwordSchema,
  next: z.string().max(2048),
});

export type AuthActionState = Readonly<{
  status:
    | "idle"
    | "invalid"
    | "failed"
    | "not_configured"
    | "check_email"
    | "email_sent";
}>;

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function loginAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signInSchema.safeParse({
    locale: formString(formData, "locale"),
    email: formString(formData, "email"),
    password: formString(formData, "password"),
    next: formString(formData, "next"),
  });
  if (!parsed.success) {
    return { status: "invalid" };
  }
  if (!isPublicSupabaseConfigured()) {
    return { status: "not_configured" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) {
    console.error("Customer sign-in failed", error);
    return { status: "failed" };
  }

  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) {
    console.error("Unable to verify signed-in customer", userError);
    return { status: "failed" };
  }

  redirect(
    safeNextPath(
      parsed.data.next,
      `/${parsed.data.locale}/account`,
    ),
  );
}

export async function signupAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse({
    locale: formString(formData, "locale"),
    email: formString(formData, "email"),
    password: formString(formData, "password"),
    confirm_password: formString(formData, "confirm_password"),
    next: formString(formData, "next"),
  });
  if (
    !parsed.success ||
    parsed.data.password !== parsed.data.confirm_password
  ) {
    return { status: "invalid" };
  }
  if (!isPublicSupabaseConfigured()) {
    return { status: "not_configured" };
  }

  const origin = getPublicSiteOrigin();
  if (!origin) {
    return { status: "not_configured" };
  }

  const next = safeNextPath(
    parsed.data.next,
    `/${parsed.data.locale}/account`,
  );
  const callbackUrl = new URL(
    `/${parsed.data.locale}/auth/callback`,
    origin,
  );
  callbackUrl.searchParams.set("next", next);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { emailRedirectTo: callbackUrl.toString() },
  });
  if (error) {
    console.error("Customer sign-up failed", error);
    return { status: "failed" };
  }

  if (data.session) {
    const { data: verified, error: verifyError } =
      await supabase.auth.getUser();
    if (verifyError || !verified.user) {
      console.error("Unable to verify newly signed-up customer", verifyError);
      return { status: "failed" };
    }
    redirect(next);
  }
  return { status: "check_email" };
}

export async function forgotPasswordAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    locale: formString(formData, "locale"),
    email: formString(formData, "email"),
    next: formString(formData, "next"),
  });
  if (!parsed.success) {
    return { status: "invalid" };
  }
  if (!isPublicSupabaseConfigured()) {
    return { status: "not_configured" };
  }

  const origin = getPublicSiteOrigin();
  if (!origin) {
    return { status: "not_configured" };
  }

  const callbackUrl = new URL(
    `/${parsed.data.locale}/auth/callback`,
    origin,
  );
  const resetPath = `/${parsed.data.locale}/auth/reset-password`;
  callbackUrl.searchParams.set("next", resetPath);
  callbackUrl.searchParams.set(
    "continue",
    safeNextPath(
      parsed.data.next,
      `/${parsed.data.locale}/account`,
    ),
  );

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    { redirectTo: callbackUrl.toString() },
  );
  if (error) {
    console.error("Customer password reset request failed", error);
  }
  return { status: "email_sent" };
}

export async function resetPasswordAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = resetPasswordSchema.safeParse({
    locale: formString(formData, "locale"),
    password: formString(formData, "password"),
    confirm_password: formString(formData, "confirm_password"),
    next: formString(formData, "next"),
  });
  if (
    !parsed.success ||
    parsed.data.password !== parsed.data.confirm_password
  ) {
    return { status: "invalid" };
  }
  if (!isPublicSupabaseConfigured()) {
    return { status: "not_configured" };
  }

  const supabase = await createClient();
  const { data: verified, error: verifyError } =
    await supabase.auth.getUser();
  if (verifyError || !verified.user) {
    console.error("Password reset requires a verified session", verifyError);
    return { status: "failed" };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    console.error("Customer password update failed", error);
    return { status: "failed" };
  }
  redirect(
    safeNextPath(
      parsed.data.next,
      `/${parsed.data.locale}/account`,
    ),
  );
}

export async function logoutAction(formData: FormData): Promise<void> {
  const locale =
    parseLocale(formString(formData, "locale")) ?? "ar";
  if (isPublicSupabaseConfigured()) {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Customer sign-out failed", error);
    }
  }
  redirect(`/${locale}/auth/login`);
}
