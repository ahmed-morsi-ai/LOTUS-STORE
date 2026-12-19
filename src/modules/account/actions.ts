"use server";

import { z } from "zod";
import { isPublicSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { egyptPhoneSchema } from "@/modules/checkout/phone";

const profileSchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    full_name: z
      .string()
      .trim()
      .max(160)
      .transform((value) => value || null)
      .refine((value) => value === null || value.length >= 2),
    phone: z
      .union([egyptPhoneSchema, z.literal("")])
      .transform((value) => value || null),
    preferred_locale: z.enum(["ar", "en"]),
  })
  .strict();

export type ProfileActionState = Readonly<{
  status: "idle" | "invalid" | "failed" | "not_configured" | "saved";
}>;

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function updateCustomerProfileAction(
  _previousState: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const parsed = profileSchema.safeParse({
    locale: formString(formData, "locale"),
    full_name: formString(formData, "full_name"),
    phone: formString(formData, "phone"),
    preferred_locale: formString(formData, "preferred_locale"),
  });
  if (!parsed.success) {
    return { status: "invalid" };
  }
  if (!isPublicSupabaseConfigured()) {
    return { status: "not_configured" };
  }

  const supabase = await createClient();
  const { data: verified, error: verifyError } =
    await supabase.auth.getUser();
  if (verifyError || !verified.user) {
    console.error("Profile update requires an authenticated customer", verifyError);
    return { status: "failed" };
  }

  const { error } = await supabase.from("customer_profiles").upsert(
    {
      user_id: verified.user.id,
      full_name: parsed.data.full_name,
      phone: parsed.data.phone,
      preferred_locale: parsed.data.preferred_locale,
    },
    { onConflict: "user_id" },
  );
  if (error) {
    console.error("Unable to update customer profile", error);
    return { status: "failed" };
  }
  return { status: "saved" };
}
