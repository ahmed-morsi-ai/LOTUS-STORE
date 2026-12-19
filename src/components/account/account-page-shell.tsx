import type { ReactNode } from "react";
import { Container } from "@/components/ui/container";
import { AccountNavigation } from "@/components/account/account-navigation";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

export function AccountPageShell({
  locale,
  title,
  children,
}: Readonly<{
  locale: StorefrontLocale;
  title: string;
  children: ReactNode;
}>) {
  return (
    <Container>
      <main className="account-page">
        <h1 className="account-page__title">{title}</h1>
        <AccountNavigation locale={locale} />
        {children}
      </main>
    </Container>
  );
}
