import { NextResponse, type NextRequest } from "next/server";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { parseLocale, safeNextPath } from "@/modules/auth/redirects";

function loginUrl(request: NextRequest, locale: "ar" | "en", error?: string) {
  const destination = new URL(`/${locale}/auth/login`, request.url);
  if (error) {
    destination.searchParams.set("error", error);
  }
  return NextResponse.redirect(destination);
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const locale = parseLocale(url.pathname.split("/")[1]);
  if (!locale) {
    return NextResponse.redirect(new URL("/ar/auth/login?error=callback", url));
  }
  if (!isPublicSupabaseConfigured()) {
    return loginUrl(request, locale, "callback");
  }

  const code = url.searchParams.get("code");
  if (!code) {
    return loginUrl(request, locale, "callback");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Auth callback code exchange failed", error);
    return loginUrl(request, locale, "callback");
  }

  const next = safeNextPath(
    url.searchParams.get("next"),
    `/${locale}/account`,
  );
  const destination = new URL(next, url.origin);
  if (destination.pathname === `/${locale}/auth/reset-password`) {
    destination.searchParams.set(
      "next",
      safeNextPath(
        url.searchParams.get("continue"),
        `/${locale}/account`,
      ),
    );
  }
  return NextResponse.redirect(destination);
}
