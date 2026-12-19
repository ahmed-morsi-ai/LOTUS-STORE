import { z } from "zod";

export function normalizeEgyptPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0020")) {
    digits = digits.slice(4);
  } else if (digits.startsWith("20") && digits.length > 10) {
    digits = digits.slice(2);
  }
  return digits;
}

export const egyptPhoneSchema = z
  .string()
  .trim()
  .min(7)
  .max(40)
  .transform(normalizeEgyptPhone)
  .refine((phone) => /^[0-9]{7,15}$/.test(phone));
