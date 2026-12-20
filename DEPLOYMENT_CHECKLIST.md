# LOTUS Deployment Checklist

## Before deployment
- Rotate and never commit Supabase, AI, payment, Bosta, and webhook secrets.
- Apply every new migration in timestamp order:
  - `20261220010000_cms_site_settings_grant.sql`
  - `20261220020000_bosta_shipping_ops.sql`
- Verify hosted schema and RLS after each migration; do not assume local migrations are live.
- Configure Vercel server-only environment variables:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `HARD_LOCK_FRAGRANCE_SALES=true` by default
  - `AI_PROVIDER`, `GEMINI_API_KEY` or `OPENAI_API_KEY`
  - `BOSTA_API_KEY`, `BOSTA_BASE_URL`, `BOSTA_PICKUP_LOCATION_ID`, `BOSTA_WEBHOOK_SECRET`, `BOSTA_DEMO_MODE`
- Confirm Bosta API credentials use Full Access so DELETE termination is authorized.
- Configure the Bosta webhook destination and test locally through Cloudflare Tunnel or ngrok with the exact webhook secret.
- Add the legal and compliance review notices only after legal review and EDA readiness are documented.

## Security and launch smoke tests
- Verify `/ar/admin` and `/en/admin` redirect signed-out visitors.
- Test owner/catalog-manager/fulfillment/support role boundaries.
- Verify fragrance purchases remain locked by both the DB flag and hard environment lock.
- Test fashion checkout, order confirmation, stock reservation, and cancellation restock exactly once.
- Test Bosta demo create, live create, AWB, sync, webhook idempotency, cancellation, and terminate scope.
- Test public pages, RTL/LTR layouts, metadata, sitemap, robots, console errors, and ICU parsing.
