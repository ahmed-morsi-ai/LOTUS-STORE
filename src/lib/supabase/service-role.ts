import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const serviceRoleEnvSchema = z.object({
  url: z.string().url(),
  serviceRoleKey: z.string().min(1),
});

export function getServiceRoleClient() {
  const parsed = serviceRoleEnvSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!parsed.success) {
    return { configured: false as const };
  }

  return {
    configured: true as const,
    client: createSupabaseClient(parsed.data.url, parsed.data.serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    }),
  };
}
