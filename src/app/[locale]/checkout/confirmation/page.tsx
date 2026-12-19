import type { Metadata } from "next";
import { cookies } from "next/headers";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { OrderConfirmationPanel } from "@/components/checkout/order-confirmation-panel";
import { Container } from "@/components/ui/container";
import { routing } from "@/i18n/routing";

const confirmationSchema = z.object({
  order_number: z.string().regex(/^LOT-[A-F0-9]{12}$/),
  order_status: z.enum([
    "pending_confirmation",
    "confirmed",
    "processing",
    "shipped",
    "delivered",
    "cancelled",
    "returned",
  ]),
  total_piasters: z.string().regex(/^\d+$/),
});

type ConfirmationPageProps = Readonly<{
  params: Promise<{ locale: string }>;
}>;

export async function generateMetadata({
  params,
}: ConfirmationPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }
  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });
  return { title: translate("orderConfirmationTitle") };
}

export default async function OrderConfirmationPage({
  params,
}: ConfirmationPageProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const cookieStore = await cookies();
  const cookieValue = cookieStore.get("lotus_order_confirmation")?.value;
  let order = null;
  if (cookieValue) {
    try {
      const parsed = confirmationSchema.safeParse(JSON.parse(cookieValue));
      if (parsed.success) {
        order = parsed.data;
      } else {
        console.error("Invalid order confirmation cookie", parsed.error);
      }
    } catch (error) {
      console.error("Unable to parse order confirmation cookie", error);
    }
  }

  const translate = await getTranslations({
    locale,
    namespace: "Storefront",
  });

  return (
    <Container>
      <main className="checkout-page">
        <h1 className="checkout-page__title">
          {translate("orderConfirmationTitle")}
        </h1>
        <OrderConfirmationPanel locale={locale} order={order} />
      </main>
    </Container>
  );
}
