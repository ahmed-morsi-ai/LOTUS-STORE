import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

function localizedPath(href: string) {
  const path = href.replace(/^\/(ar|en)(?=\/|[?#]|$)/, "") || "/";
  const contactPage = path.match(/^\/pages\/contact([?#].*)?$/);
  if (contactPage) {
    return `/contact${contactPage[1] ?? ""}`;
  }
  const match = path.match(
    /^\/(?:about|size-guide|policies\/([a-z0-9]+(?:-[a-z0-9]+)*))([?#].*)?$/,
  );
  if (!match) {
    return path;
  }
  const slug = path.startsWith("/about")
    ? "about"
    : path.startsWith("/size-guide")
      ? "size-guide"
      : match[1];
  return `/pages/${slug}${match[2] ?? ""}`;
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
