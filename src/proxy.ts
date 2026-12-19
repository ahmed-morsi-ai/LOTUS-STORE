import { createServerClient } from "@supabase/ssr";
import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import {
  getPublicSupabaseEnv,
  isPublicSupabaseConfigured,
} from "@/lib/supabase/env";
import { routing } from "@/i18n/routing";

const intlMiddleware = createMiddleware(routing);

function isLocalizedRoute(request: NextRequest) {
  const locale = request.nextUrl.pathname.split("/")[1];
  return locale === "ar" || locale === "en";
}

export default async function proxy(request: NextRequest) {
  if (!isLocalizedRoute(request) || !isPublicSupabaseConfigured()) {
    return intlMiddleware(request);
  }

  const { url, publishableKey } = getPublicSupabaseEnv();
  const refreshedCookieResponse = NextResponse.next({ request });
  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          request.cookies.set(name, value);
          refreshedCookieResponse.cookies.set(name, value, options);
        }
      },
    },
  });

  await supabase.auth.getClaims();

  const response = intlMiddleware(request);
  for (const cookie of refreshedCookieResponse.cookies.getAll()) {
    response.cookies.set(cookie);
  }
  return response;
}

export const config = {
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
