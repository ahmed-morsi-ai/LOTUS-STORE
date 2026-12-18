import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

function localizedPath(href: string) {
  return href.replace(/^\/(ar|en)(?=\/|[?#]|$)/, "") || "/";
}

export function CmsLink({
  href,
  locale,
  children,
  className,
}: Readonly<{
  href: string;
  locale: StorefrontLocale;
  children: ReactNode;
  className?: string;
}>) {
  if (/^https?:\/\//i.test(href)) {
    return (
      <a className={className} href={href}>
        {children}
      </a>
    );
  }

  return (
    <Link className={className} href={localizedPath(href)} locale={locale}>
      {children}
    </Link>
  );
}
