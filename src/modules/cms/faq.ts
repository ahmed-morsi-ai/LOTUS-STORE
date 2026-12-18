import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { throwOnQueryError } from "@/modules/cms/storefront-shell";

const faqItemSchema = z.object({
  id: z.string().uuid(),
  question_ar: z.string().trim().min(1).max(500),
  question_en: z.string().trim().min(1).max(500),
  answer_ar: z.string(),
  answer_en: z.string(),
});

export type FaqItem = Readonly<{
  id: string;
  question: string;
  answer: string;
}>;

export const getPublishedFaqItems = cache(
  async (requestedLocale: string): Promise<FaqItem[]> => {
    const locale = z.enum(["ar", "en"]).parse(requestedLocale);
    const supabase = await createClient();
    const result = await supabase
      .from("faq_items")
      .select("id, question_ar, question_en, answer_ar, answer_en")
      .eq("status", "published")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    throwOnQueryError("FAQ items", result.error);
    return z
      .array(faqItemSchema)
      .parse(result.data ?? [])
      .filter((item) => {
        const answer = locale === "ar" ? item.answer_ar : item.answer_en;
        return answer.trim().length > 0;
      })
      .map((item) => ({
        id: item.id,
        question: locale === "ar" ? item.question_ar : item.question_en,
        answer: (locale === "ar" ? item.answer_ar : item.answer_en).trim(),
      }));
  },
);
