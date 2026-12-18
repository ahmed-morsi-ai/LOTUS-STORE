"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type WaitlistActionState =
  | { status: "idle" }
  | { status: "invalid" }
  | { status: "error" }
  | { status: "success" };

const waitlistInputSchema = z.object({
  email: z.string().trim().email().max(320),
  locale: z.enum(["ar", "en"]),
  consent: z.literal(true),
});

export async function joinFragranceWaitlist(
  _previousState: WaitlistActionState,
  formData: FormData,
): Promise<WaitlistActionState> {
  const parsed = waitlistInputSchema.safeParse({
    email: formData.get("email"),
    locale: formData.get("locale"),
    consent: formData.get("consent") === "on",
  });

  if (!parsed.success) {
    return { status: "invalid" };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("join_waitlist", {
    p_email: parsed.data.email,
    p_locale: parsed.data.locale,
    p_consented: parsed.data.consent,
  });

  if (error) {
    console.error("Unable to add a fragrance waitlist subscriber", error);
    return { status: "error" };
  }

  return { status: "success" };
}
