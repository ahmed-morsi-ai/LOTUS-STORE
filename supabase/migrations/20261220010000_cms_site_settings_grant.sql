BEGIN;

-- Owner writes are already enforced by site_settings_owner_update.
-- This additive grant allows the owner settings workspace to update the
-- fragrance flag through the authenticated Supabase session client.
GRANT UPDATE (fragrance_sales_enabled)
ON public.site_settings TO authenticated;

COMMIT;
