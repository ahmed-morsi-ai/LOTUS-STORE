import type { StorefrontLocale } from "@/modules/cms/storefront-shell";

export function formatPiasters(
  amount: string | number,
  locale: StorefrontLocale,
) {
  const parsed = BigInt(amount);
  const whole = parsed / BigInt(100);
  const fraction = (parsed % BigInt(100)).toString().padStart(2, "0");
  const formatter = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  const parts = formatter.formatToParts(whole);
  const lastNumericPartIndex = parts.reduce(
    (lastIndex, part, index) =>
      part.type === "integer" || part.type === "group" ? index : lastIndex,
    -1,
  );
  const decimal = new Intl.NumberFormat(
    locale === "ar" ? "ar-EG" : "en-EG",
    { minimumFractionDigits: 1 },
  )
    .formatToParts(1.1)
    .find((part) => part.type === "decimal")?.value;

  if (!decimal || lastNumericPartIndex < 0) {
    throw new Error("Unable to format the EGP amount for this locale");
  }

  const localizedFraction = new Intl.NumberFormat(
    locale === "ar" ? "ar-EG" : "en-EG",
    { minimumIntegerDigits: 2, useGrouping: false },
  ).format(Number(fraction));
  parts.splice(
    lastNumericPartIndex + 1,
    0,
    { type: "decimal", value: decimal },
    { type: "fraction", value: localizedFraction },
  );

  return parts.map((part) => part.value).join("");
}
