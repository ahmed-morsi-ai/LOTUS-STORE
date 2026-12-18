import { z } from "zod";

function isSafeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function isSafeCmsHref(value: string) {
  if (/[\u0000-\u001f\u007f\\]/.test(value)) {
    return false;
  }

  if (value.startsWith("/") && !value.startsWith("//")) {
    return true;
  }

  return isSafeHttpUrl(value);
}

export const safeCmsHrefSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine(isSafeCmsHref, "CMS links must be local paths or HTTP(S) URLs");

export const publicHttpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(isSafeHttpUrl, "URL must use HTTP(S) without embedded credentials");
