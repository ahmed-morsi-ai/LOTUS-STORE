import { z } from "zod";

const localeSchema = z.enum(["ar", "en"]);
const localOrigin = "https://lotus.invalid";

export function parseLocale(value: unknown): "ar" | "en" | null {
  const parsed = localeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function safeNextPath(
  value: unknown,
  fallback: string,
): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f]/.test(value) ||
    /%(?:25)*(?:2f|5c)/i.test(value)
  ) {
    return fallback;
  }

  try {
    const url = new URL(value, localOrigin);
    if (url.origin !== localOrigin || url.pathname.startsWith("//")) {
      return fallback;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function getPublicSiteOrigin(): string | null {
  const parsed = z.string().url().safeParse(process.env.NEXT_PUBLIC_SITE_URL);
  if (!parsed.success) {
    return null;
  }
  const url = new URL(parsed.data);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    (process.env.NODE_ENV === "production" && url.protocol !== "https:") ||
    url.username.length > 0 ||
    url.password.length > 0
  ) {
    return null;
  }
  return url.origin;
}
