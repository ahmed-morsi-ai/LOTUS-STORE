import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { AuthForm, type AuthMode } from "@/components/auth/auth-form";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

const titleKey: Record<AuthMode, string> = {
  login: "loginTitle",
  signup: "signupTitle",
  forgot: "forgotPasswordTitle",
  reset: "resetPasswordTitle",
};

export function AuthPage({
  locale,
  mode,
  next,
  notice,
}: Readonly<{
  locale: StorefrontLocale;
  mode: AuthMode;
  next: string;
  notice?: string;
}>) {
  const translate = useTranslations("Auth");
  const configured = isPublicSupabaseConfigured();
  const nextQuery = next !== `/${locale}/account` ? { next } : undefined;
  let navigation: ReactNode = null;

  if (mode === "login") {
    navigation = (
      <>
        <Link href={{ pathname: "/auth/signup", query: nextQuery }}>
          {translate("signupLink")}
        </Link>
        <Link href={{ pathname: "/auth/forgot-password", query: nextQuery }}>
          {translate("forgotPasswordLink")}
        </Link>
      </>
    );
  } else if (mode !== "reset") {
    navigation = (
      <Link href={{ pathname: "/auth/login", query: nextQuery }}>
        {translate("loginLink")}
      </Link>
    );
  }

  return (
    <Container>
      <main className="auth-page">
        <h1 className="auth-page__title">{translate(titleKey[mode])}</h1>
        {notice && (
          <p aria-live="polite" className="auth-page__notice" role="status">
            {translate(notice)}
          </p>
        )}
        {configured ? (
          <AuthForm locale={locale} mode={mode} next={next} />
        ) : (
          <p aria-live="polite" className="auth-page__notice" role="status">
            {translate("authenticationNotConfigured")}
          </p>
        )}
        {navigation && <nav className="auth-page__navigation">{navigation}</nav>}
      </main>
    </Container>
  );
}
