BEGIN;

INSERT INTO public.site_settings (
  id,
  cod_enabled,
  fragrance_sales_enabled,
  online_payments_enabled,
  maintenance_mode,
  show_prices,
  legal_draft_notice_enabled,
  currency
)
VALUES (
  1,
  false,
  false,
  false,
  true,
  true,
  true,
  'EGP'
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
