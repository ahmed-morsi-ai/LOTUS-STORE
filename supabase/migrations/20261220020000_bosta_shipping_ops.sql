BEGIN;

ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS external_delivery_id text,
  ADD COLUMN IF NOT EXISTS business_reference text,
  ADD COLUMN IF NOT EXISTS state_code text,
  ADD COLUMN IF NOT EXISTS state_label text,
  ADD COLUMN IF NOT EXISTS cod_piasters bigint
    CONSTRAINT shipments_cod_piasters_nonnegative CHECK (cod_piasters IS NULL OR cod_piasters >= 0),
  ADD COLUMN IF NOT EXISTS package_type text,
  ADD COLUMN IF NOT EXISTS allow_to_open_package boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS awb_url_or_ref text,
  ADD COLUMN IF NOT EXISTS raw_status_summary jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(raw_status_summary) = 'object'),
  ADD COLUMN IF NOT EXISTS last_synced_at timestamptz;

CREATE TABLE IF NOT EXISTS public.shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid REFERENCES public.shipments (id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders (id) ON DELETE RESTRICT,
  delivery_id text,
  state_code text,
  state_label text,
  event_type text,
  timestamp text,
  payload_digest text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(raw_payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shipping_area_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  governorate_code text NOT NULL,
  city_id text,
  city_name text,
  zone_id text,
  zone_name text,
  district_id text,
  district_name text,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (governorate_code, city_id, zone_id, district_id)
);

ALTER TABLE public.shipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipping_area_mappings ENABLE ROW LEVEL SECURITY;

CREATE POLICY shipment_events_operations_read
ON public.shipment_events FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator', 'support']::public.app_role[]
  )
);

CREATE POLICY shipment_events_operations_write
ON public.shipment_events FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator']::public.app_role[]
  )
);

CREATE POLICY shipping_area_mappings_owner_all
ON public.shipping_area_mappings FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(ARRAY['owner']::public.app_role[])
)
WITH CHECK (
  private.current_user_has_any_role(ARRAY['owner']::public.app_role[])
);

GRANT SELECT, INSERT, UPDATE ON public.shipments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.shipment_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_area_mappings TO authenticated;

COMMIT;
