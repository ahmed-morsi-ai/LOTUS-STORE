import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { logoutAction } from "@/modules/auth/actions";
import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

export function AccountNavigation({
  locale,
}: Readonly<{ locale: StorefrontLocale }>) {
  const translate = useTranslations("Account");

  return (
    <nav aria-label={translate("navigationLabel")} className="account-navigation">
      <Link href="/account">{translate("profileTitle")}</Link>
      <Link href="/account/orders">{translate("ordersTitle")}</Link>
      <form action={logoutAction}>
        <input name="locale" type="hidden" value={locale} />
        <button className="ui-button ui-button--secondary" type="submit">
          {translate("signOut")}
        </button>
      </form>
    </nav>
  );
}
