CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

CREATE TYPE public.app_role AS ENUM (
  'owner',
  'catalog_manager',
  'fulfillment_operator',
  'support'
);

CREATE TYPE public.publication_status AS ENUM ('draft', 'published', 'archived');
CREATE TYPE public.product_type AS ENUM ('fashion', 'fragrance');
CREATE TYPE public.compliance_status AS ENUM (
  'not_required',
  'pending',
  'approved',
  'rejected'
);
CREATE TYPE public.homepage_section_type AS ENUM (
  'hero',
  'editorial',
  'category_feature',
  'product_rail',
  'story',
  'trust',
  'custom'
);
CREATE TYPE public.cms_block_type AS ENUM (
  'heading',
  'text',
  'image',
  'cta',
  'product_grid',
  'spacer'
);
CREATE TYPE public.discount_type AS ENUM ('fixed_piasters', 'percentage_basis_points');
CREATE TYPE public.order_status AS ENUM (
  'pending_confirmation',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'returned'
);
CREATE TYPE public.payment_status AS ENUM (
  'pending',
  'authorized',
  'paid',
  'failed',
  'partially_refunded',
  'refunded'
);
CREATE TYPE public.payment_method AS ENUM ('cod', 'online');
CREATE TYPE public.shipment_status AS ENUM (
  'not_fulfilled',
  'ready',
  'shipped',
  'delivered',
  'exception',
  'returned',
  'cancelled'
);

CREATE FUNCTION private.normalize_phone(p_phone text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_digits text := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
BEGIN
  IF left(v_digits, 4) = '0020' THEN
    v_digits := substr(v_digits, 5);
  ELSIF left(v_digits, 2) = '20' AND length(v_digits) > 10 THEN
    v_digits := substr(v_digits, 3);
  END IF;

  RETURN v_digits;
END;
$$;

CREATE FUNCTION private.jsonb_has_html_key(p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_entry record;
BEGIN
  IF jsonb_typeof(p_value) = 'object' THEN
    FOR v_entry IN SELECT key, value FROM jsonb_each(p_value)
    LOOP
      IF lower(v_entry.key) = 'html'
         OR private.jsonb_has_html_key(v_entry.value) THEN
        RETURN true;
      END IF;
    END LOOP;
  ELSIF jsonb_typeof(p_value) = 'array' THEN
    FOR v_entry IN SELECT value FROM jsonb_array_elements(p_value)
    LOOP
      IF private.jsonb_has_html_key(v_entry.value) THEN
        RETURN true;
      END IF;
    END LOOP;
  END IF;

  RETURN false;
END;
$$;

CREATE FUNCTION private.jsonb_has_unsafe_url(p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_entry record;
  v_url text;
BEGIN
  IF jsonb_typeof(p_value) = 'object' THEN
    FOR v_entry IN SELECT key, value FROM jsonb_each(p_value)
    LOOP
      IF lower(v_entry.key) IN ('url', 'href', 'src')
         AND jsonb_typeof(v_entry.value) = 'string' THEN
        v_url := v_entry.value #>> '{}';
        IF v_url ~* '^\s*(javascript|data|vbscript):' THEN
          RETURN true;
        END IF;
      END IF;

      IF private.jsonb_has_unsafe_url(v_entry.value) THEN
        RETURN true;
      END IF;
    END LOOP;
  ELSIF jsonb_typeof(p_value) = 'array' THEN
    FOR v_entry IN SELECT value FROM jsonb_array_elements(p_value)
    LOOP
      IF private.jsonb_has_unsafe_url(v_entry.value) THEN
        RETURN true;
      END IF;
    END LOOP;
  END IF;

  RETURN false;
END;
$$;

CREATE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TABLE public.user_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name text,
  phone text,
  locale text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (full_name IS NULL OR length(btrim(full_name)) BETWEEN 1 AND 160)
);

CREATE TABLE public.customer_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name text,
  phone text,
  preferred_locale text NOT NULL DEFAULT 'ar' CHECK (preferred_locale IN ('ar', 'en')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (full_name IS NULL OR length(btrim(full_name)) BETWEEN 1 AND 160)
);

CREATE TABLE public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  granted_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION private.current_user_has_any_role(p_roles public.app_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles AS user_role
    WHERE user_role.user_id = auth.uid()
      AND user_role.role = ANY (p_roles)
  );
$$;

CREATE TABLE public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path text NOT NULL UNIQUE CHECK (length(btrim(storage_path)) BETWEEN 1 AND 1024),
  original_name text NOT NULL CHECK (length(btrim(original_name)) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (
    mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')
  ),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes BETWEEN 1 AND 10485760),
  alt_ar text NOT NULL CHECK (length(btrim(alt_ar)) BETWEEN 1 AND 500),
  alt_en text NOT NULL CHECK (length(btrim(alt_en)) BETWEEN 1 AND 500),
  uploaded_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (storage_path !~ '(^/|(^|/)\.\.(/|$))')
);

CREATE TABLE public.site_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  brand_name_ar text,
  brand_name_en text,
  tagline_ar text,
  tagline_en text,
  logo_asset_id uuid REFERENCES public.media_assets (id) ON DELETE RESTRICT,
  contact_email text,
  contact_phone text,
  contact_address_ar text,
  contact_address_en text,
  cod_enabled boolean NOT NULL DEFAULT false,
  fragrance_sales_enabled boolean NOT NULL DEFAULT false,
  online_payments_enabled boolean NOT NULL DEFAULT false,
  maintenance_mode boolean NOT NULL DEFAULT true,
  show_prices boolean NOT NULL DEFAULT true,
  legal_draft_notice_enabled boolean NOT NULL DEFAULT true,
  currency char(3) NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (brand_name_ar IS NULL OR length(brand_name_ar) <= 160),
  CHECK (brand_name_en IS NULL OR length(brand_name_en) <= 160),
  CHECK (tagline_ar IS NULL OR length(tagline_ar) <= 500),
  CHECK (tagline_en IS NULL OR length(tagline_en) <= 500)
);

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_category_id uuid REFERENCES public.categories (id) ON DELETE SET NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 1 AND 160),
  name_en text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 160),
  description_ar text,
  description_en text,
  image_asset_id uuid REFERENCES public.media_assets (id) ON DELETE RESTRICT,
  status public.publication_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  product_type public.product_type NOT NULL,
  name_ar text NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 1 AND 240),
  name_en text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 240),
  description_ar text,
  description_en text,
  product_details jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (
      jsonb_typeof(product_details) = 'object'
      AND NOT private.jsonb_has_html_key(product_details)
      AND NOT private.jsonb_has_unsafe_url(product_details)
    ),
  status public.publication_status NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.product_sales_controls (
  product_id uuid PRIMARY KEY REFERENCES public.products (id) ON DELETE CASCADE,
  is_purchasable boolean NOT NULL DEFAULT false,
  compliance_status public.compliance_status NOT NULL DEFAULT 'pending',
  compliance_reference text,
  approved_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  approved_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    compliance_status <> 'approved'
    OR (
      compliance_reference IS NOT NULL
      AND length(btrim(compliance_reference)) BETWEEN 1 AND 240
      AND approved_by IS NOT NULL
      AND approved_at IS NOT NULL
    )
  )
);

CREATE TABLE public.product_categories (
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories (id) ON DELETE RESTRICT,
  is_primary boolean NOT NULL DEFAULT false,
  PRIMARY KEY (product_id, category_id)
);

CREATE UNIQUE INDEX product_categories_one_primary_per_product
  ON public.product_categories (product_id)
  WHERE is_primary;

CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE RESTRICT,
  sku text NOT NULL UNIQUE CHECK (length(btrim(sku)) BETWEEN 1 AND 100),
  size_label text CHECK (
    size_label IS NULL OR length(btrim(size_label)) BETWEEN 1 AND 80
  ),
  volume_ml numeric(8, 2) CHECK (
    volume_ml IS NULL OR volume_ml BETWEEN 0.01 AND 10000
  ),
  price_piasters bigint NOT NULL
    CHECK (price_piasters BETWEEN 0 AND 100000000000000),
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (
      jsonb_typeof(attributes) = 'object'
      AND NOT private.jsonb_has_html_key(attributes)
      AND NOT private.jsonb_has_unsafe_url(attributes)
      AND NOT (attributes ?| ARRAY['size', 'size_label', 'volume_ml'])
    ),
  is_active boolean NOT NULL DEFAULT true,
  is_available boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX product_variants_product_id_idx ON public.product_variants (product_id);

CREATE TABLE public.inventory_items (
  variant_id uuid PRIMARY KEY REFERENCES public.product_variants (id) ON DELETE RESTRICT,
  on_hand integer NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.inventory_costs (
  variant_id uuid PRIMARY KEY REFERENCES public.product_variants (id) ON DELETE RESTRICT,
  unit_cost_piasters bigint NOT NULL CHECK (unit_cost_piasters >= 0),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.product_media (
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  media_asset_id uuid NOT NULL REFERENCES public.media_assets (id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  PRIMARY KEY (product_id, media_asset_id)
);

CREATE UNIQUE INDEX product_media_one_primary_per_product
  ON public.product_media (product_id)
  WHERE is_primary;

CREATE TABLE public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 1 AND 240),
  name_en text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 240),
  description_ar text,
  description_en text,
  image_asset_id uuid REFERENCES public.media_assets (id) ON DELETE RESTRICT,
  status public.publication_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.collection_products (
  collection_id uuid NOT NULL REFERENCES public.collections (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, product_id)
);

CREATE TABLE public.homepage_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_type public.homepage_section_type NOT NULL,
  title_ar text,
  title_en text,
  status public.publication_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE public.content_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_ar text NOT NULL CHECK (length(btrim(title_ar)) BETWEEN 1 AND 240),
  title_en text NOT NULL CHECK (length(btrim(title_en)) BETWEEN 1 AND 240),
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  status public.publication_status NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.cms_content_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid REFERENCES public.content_pages (id) ON DELETE CASCADE,
  homepage_section_id uuid REFERENCES public.homepage_sections (id) ON DELETE CASCADE,
  block_type public.cms_block_type NOT NULL,
  content jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (
      jsonb_typeof(content) = 'object'
      AND NOT private.jsonb_has_html_key(content)
      AND NOT private.jsonb_has_unsafe_url(content)
    ),
  media_asset_id uuid REFERENCES public.media_assets (id) ON DELETE RESTRICT,
  collection_id uuid REFERENCES public.collections (id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products (id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((page_id IS NOT NULL) <> (homepage_section_id IS NOT NULL)),
  CHECK (block_type <> 'image' OR media_asset_id IS NOT NULL)
);

CREATE INDEX cms_content_blocks_page_order_idx
  ON public.cms_content_blocks (page_id, sort_order)
  WHERE page_id IS NOT NULL;
CREATE INDEX cms_content_blocks_homepage_order_idx
  ON public.cms_content_blocks (homepage_section_id, sort_order)
  WHERE homepage_section_id IS NOT NULL;

CREATE TABLE public.faq_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_ar text NOT NULL CHECK (length(btrim(question_ar)) BETWEEN 1 AND 500),
  question_en text NOT NULL CHECK (length(btrim(question_en)) BETWEEN 1 AND 500),
  answer_ar text NOT NULL,
  answer_en text NOT NULL,
  status public.publication_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.navigation_menus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_key text NOT NULL UNIQUE CHECK (menu_key IN ('primary', 'footer')),
  status public.publication_status NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.navigation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_id uuid NOT NULL REFERENCES public.navigation_menus (id) ON DELETE CASCADE,
  label_ar text NOT NULL CHECK (length(btrim(label_ar)) BETWEEN 1 AND 160),
  label_en text NOT NULL CHECK (length(btrim(label_en)) BETWEEN 1 AND 160),
  href text NOT NULL CHECK (
    length(btrim(href)) BETWEEN 1 AND 2048
    AND href !~* '^\s*(javascript|data|vbscript):'
  ),
  status public.publication_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_ar text NOT NULL CHECK (length(btrim(message_ar)) BETWEEN 1 AND 500),
  message_en text NOT NULL CHECK (length(btrim(message_en)) BETWEEN 1 AND 500),
  href text CHECK (
    href IS NULL OR (
      length(btrim(href)) <= 2048
      AND href !~* '^\s*(javascript|data|vbscript):'
    )
  ),
  status public.publication_status NOT NULL DEFAULT 'draft',
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE public.trust_pillars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_ar text NOT NULL CHECK (length(btrim(title_ar)) BETWEEN 1 AND 200),
  title_en text NOT NULL CHECK (length(btrim(title_en)) BETWEEN 1 AND 200),
  description_ar text,
  description_en text,
  icon_key text,
  status public.publication_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.social_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_key text NOT NULL CHECK (length(btrim(platform_key)) BETWEEN 1 AND 80),
  label_ar text NOT NULL CHECK (length(btrim(label_ar)) BETWEEN 1 AND 160),
  label_en text NOT NULL CHECK (length(btrim(label_en)) BETWEEN 1 AND 160),
  href text NOT NULL CHECK (
    href ~* '^https?://'
    AND href !~* '^\s*(javascript|data|vbscript):'
  ),
  status public.publication_status NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.shipping_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  governorate_code text NOT NULL UNIQUE
    CHECK (governorate_code ~ '^[a-z0-9_-]{1,80}$'),
  name_ar text NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 1 AND 160),
  name_en text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 160),
  fee_piasters bigint NOT NULL
    CHECK (fee_piasters BETWEEN 0 AND 100000000000000),
  is_active boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.discount_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_-]{2,64}$'),
  discount_type public.discount_type NOT NULL,
  value bigint NOT NULL CHECK (value > 0),
  max_discount_piasters bigint CHECK (max_discount_piasters IS NULL OR max_discount_piasters > 0),
  minimum_subtotal_piasters bigint NOT NULL DEFAULT 0
    CHECK (minimum_subtotal_piasters >= 0),
  usage_limit bigint CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count bigint NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_type <> 'percentage_basis_points' OR value <= 10000),
  CHECK (discount_type <> 'fixed_piasters' OR value <= 100000000000000),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE public.waitlist_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (
    email = lower(email)
    AND length(email) BETWEEN 3 AND 320
    AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  locale text NOT NULL CHECK (locale IN ('ar', 'en')),
  consented_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE
    CHECK (order_number ~ '^LOT-[A-F0-9]{12}$'),
  idempotency_key uuid NOT NULL UNIQUE,
  customer_name text NOT NULL CHECK (length(btrim(customer_name)) BETWEEN 2 AND 160),
  customer_phone text NOT NULL CHECK (length(btrim(customer_phone)) BETWEEN 7 AND 40),
  customer_phone_normalized text GENERATED ALWAYS AS (
    private.normalize_phone(customer_phone)
  ) STORED,
  customer_email text CHECK (
    customer_email IS NULL OR length(customer_email) <= 320
  ),
  shipping_address jsonb NOT NULL CHECK (jsonb_typeof(shipping_address) = 'object'),
  locale text NOT NULL CHECK (locale IN ('ar', 'en')),
  currency char(3) NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
  status public.order_status NOT NULL DEFAULT 'pending_confirmation',
  payment_method public.payment_method NOT NULL DEFAULT 'cod',
  payment_status public.payment_status NOT NULL DEFAULT 'pending',
  shipment_status public.shipment_status NOT NULL DEFAULT 'not_fulfilled',
  subtotal_piasters bigint NOT NULL CHECK (subtotal_piasters >= 0),
  discount_piasters bigint NOT NULL DEFAULT 0 CHECK (discount_piasters >= 0),
  shipping_piasters bigint NOT NULL CHECK (shipping_piasters >= 0),
  total_piasters bigint NOT NULL CHECK (total_piasters >= 0),
  discount_code_id uuid REFERENCES public.discount_codes (id) ON DELETE SET NULL,
  discount_code_snapshot text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_piasters <= subtotal_piasters),
  CHECK (total_piasters = subtotal_piasters - discount_piasters + shipping_piasters),
  CHECK (customer_phone_normalized ~ '^[0-9]{7,15}$')
);

CREATE INDEX orders_created_at_idx ON public.orders (created_at DESC);
CREATE INDEX orders_customer_phone_normalized_idx
  ON public.orders (customer_phone_normalized);

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants (id) ON DELETE RESTRICT,
  sku_snapshot text NOT NULL,
  product_name_ar_snapshot text NOT NULL,
  product_name_en_snapshot text NOT NULL,
  attributes_snapshot jsonb NOT NULL CHECK (jsonb_typeof(attributes_snapshot) = 'object'),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  unit_price_piasters bigint NOT NULL CHECK (unit_price_piasters >= 0),
  line_total_piasters bigint NOT NULL CHECK (line_total_piasters >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (line_total_piasters = unit_price_piasters * quantity)
);

CREATE INDEX order_items_order_id_idx ON public.order_items (order_id);

CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants (id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders (id) ON DELETE RESTRICT,
  on_hand_delta integer NOT NULL DEFAULT 0,
  reserved_delta integer NOT NULL DEFAULT 0,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 120),
  reference text,
  changed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (on_hand_delta <> 0 OR reserved_delta <> 0)
);

CREATE INDEX inventory_movements_variant_created_idx
  ON public.inventory_movements (variant_id, created_at DESC);

CREATE TABLE public.discount_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  discount_code_id uuid NOT NULL REFERENCES public.discount_codes (id) ON DELETE RESTRICT,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders (id) ON DELETE RESTRICT,
  amount_piasters bigint NOT NULL CHECK (amount_piasters > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders (id) ON DELETE RESTRICT,
  carrier_code text CHECK (carrier_code IS NULL OR length(btrim(carrier_code)) <= 80),
  tracking_number text CHECK (
    tracking_number IS NULL OR length(btrim(tracking_number)) BETWEEN 1 AND 160
  ),
  status public.shipment_status NOT NULL DEFAULT 'ready',
  shipped_at timestamptz,
  delivered_at timestamptz,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE RESTRICT,
  from_status public.order_status,
  to_status public.order_status NOT NULL,
  reason text,
  changed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX order_status_history_order_created_idx
  ON public.order_status_history (order_id, created_at DESC);

CREATE TABLE public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (length(btrim(provider)) BETWEEN 1 AND 80),
  provider_event_id text NOT NULL CHECK (length(btrim(provider_event_id)) BETWEEN 1 AND 240),
  idempotency_key uuid NOT NULL UNIQUE,
  event_type text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 1 AND 160),
  order_id uuid REFERENCES public.orders (id) ON DELETE RESTRICT,
  payload_digest text NOT NULL CHECK (payload_digest ~ '^[a-f0-9]{64}$'),
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE public.business_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  amount_piasters bigint NOT NULL CHECK (amount_piasters > 0),
  category text NOT NULL CHECK (length(btrim(category)) BETWEEN 1 AND 100),
  incurred_on date NOT NULL,
  notes text,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  action text NOT NULL CHECK (length(btrim(action)) BETWEEN 1 AND 120),
  target_type text NOT NULL CHECK (length(btrim(target_type)) BETWEEN 1 AND 120),
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_created_at_idx ON public.audit_logs (created_at DESC);

CREATE FUNCTION private.create_product_sales_controls()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.product_sales_controls (
    product_id,
    is_purchasable,
    compliance_status
  )
  VALUES (
    NEW.id,
    false,
    CASE
      WHEN NEW.product_type = 'fashion' THEN 'not_required'::public.compliance_status
      ELSE 'pending'::public.compliance_status
    END
  );
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.create_inventory_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.inventory_items (variant_id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.validate_variant_department_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_department public.product_type;
BEGIN
  SELECT product.product_type
  INTO v_department
  FROM public.products AS product
  WHERE product.id = NEW.product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found for variant';
  END IF;

  IF v_department = 'fragrance'
     AND (NEW.volume_ml IS NULL OR NEW.size_label IS NOT NULL) THEN
    RAISE EXCEPTION 'Fragrance variants require volume_ml and cannot use size_label';
  END IF;

  IF v_department = 'fashion' AND NEW.volume_ml IS NOT NULL THEN
    RAISE EXCEPTION 'Fashion variants cannot use volume_ml';
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION private.set_media_asset_uploader()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.uploaded_by := auth.uid();
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.sync_variant_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.product_variants
  SET is_available = (NEW.on_hand > NEW.reserved),
      updated_at = now()
  WHERE id = NEW.variant_id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.prevent_product_type_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.product_type IS DISTINCT FROM OLD.product_type THEN
    RAISE EXCEPTION 'Product type cannot be changed after creation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.prevent_order_item_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Order item snapshots are immutable';
END;
$$;

CREATE TRIGGER products_create_sales_controls
AFTER INSERT ON public.products
FOR EACH ROW EXECUTE FUNCTION private.create_product_sales_controls();

CREATE TRIGGER product_variants_create_inventory_item
AFTER INSERT ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION private.create_inventory_item();

CREATE TRIGGER product_variants_validate_department_fields
BEFORE INSERT OR UPDATE OF product_id, size_label, volume_ml
ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION private.validate_variant_department_fields();

CREATE TRIGGER media_assets_set_uploader
BEFORE INSERT ON public.media_assets
FOR EACH ROW EXECUTE FUNCTION private.set_media_asset_uploader();

CREATE TRIGGER inventory_sync_variant_availability
AFTER INSERT OR UPDATE OF on_hand, reserved ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.sync_variant_availability();

CREATE TRIGGER products_prevent_type_change
BEFORE UPDATE OF product_type ON public.products
FOR EACH ROW EXECUTE FUNCTION private.prevent_product_type_change();

CREATE TRIGGER order_items_immutable
BEFORE UPDATE OR DELETE ON public.order_items
FOR EACH ROW EXECUTE FUNCTION private.prevent_order_item_mutation();

CREATE TRIGGER user_profiles_set_updated_at
BEFORE UPDATE ON public.user_profiles
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER customer_profiles_set_updated_at
BEFORE UPDATE ON public.customer_profiles
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER site_settings_set_updated_at
BEFORE UPDATE ON public.site_settings
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER categories_set_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER products_set_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER sales_controls_set_updated_at
BEFORE UPDATE ON public.product_sales_controls
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER variants_set_updated_at
BEFORE UPDATE ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER inventory_items_set_updated_at
BEFORE UPDATE ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER collections_set_updated_at
BEFORE UPDATE ON public.collections
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER homepage_sections_set_updated_at
BEFORE UPDATE ON public.homepage_sections
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER content_pages_set_updated_at
BEFORE UPDATE ON public.content_pages
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER cms_content_blocks_set_updated_at
BEFORE UPDATE ON public.cms_content_blocks
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER faq_items_set_updated_at
BEFORE UPDATE ON public.faq_items
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER navigation_menus_set_updated_at
BEFORE UPDATE ON public.navigation_menus
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER navigation_items_set_updated_at
BEFORE UPDATE ON public.navigation_items
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER announcements_set_updated_at
BEFORE UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trust_pillars_set_updated_at
BEFORE UPDATE ON public.trust_pillars
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER social_links_set_updated_at
BEFORE UPDATE ON public.social_links
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER shipping_zones_set_updated_at
BEFORE UPDATE ON public.shipping_zones
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER discounts_set_updated_at
BEFORE UPDATE ON public.discount_codes
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER orders_set_updated_at
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER shipments_set_updated_at
BEFORE UPDATE ON public.shipments
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER expenses_set_updated_at
BEFORE UPDATE ON public.business_expenses
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE FUNCTION public.assign_admin_role(
  p_user_id uuid,
  p_role public.app_role
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_previous_role public.app_role;
BEGIN
  IF NOT private.current_user_has_any_role(ARRAY['owner']::public.app_role[]) THEN
    RAISE EXCEPTION 'Owner role required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('lotus-admin-roles', 0));

  SELECT role INTO v_previous_role
  FROM public.user_roles
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_previous_role = 'owner'
     AND p_role <> 'owner'
     AND (
       SELECT count(*)
       FROM public.user_roles
       WHERE role = 'owner'
     ) <= 1 THEN
    RAISE EXCEPTION 'The last owner cannot remove their own owner role';
  END IF;

  INSERT INTO public.user_roles (user_id, role, granted_by)
  VALUES (p_user_id, p_role, auth.uid())
  ON CONFLICT (user_id)
  DO UPDATE SET role = EXCLUDED.role, granted_by = auth.uid();

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    'admin_role_assigned',
    'user_role',
    p_user_id::text,
    jsonb_build_object('role', p_role)
  );
END;
$$;

CREATE FUNCTION public.remove_admin_role(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.app_role;
BEGIN
  IF NOT private.current_user_has_any_role(ARRAY['owner']::public.app_role[]) THEN
    RAISE EXCEPTION 'Owner role required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('lotus-admin-roles', 0));

  SELECT role INTO v_role
  FROM public.user_roles
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_role = 'owner'
     AND (
       SELECT count(*)
       FROM public.user_roles
       WHERE role = 'owner'
     ) <= 1 THEN
    RAISE EXCEPTION 'The last owner cannot remove their own owner role';
  END IF;

  DELETE FROM public.user_roles WHERE user_id = p_user_id;

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    'admin_role_removed',
    'user_role',
    p_user_id::text,
    jsonb_build_object('previous_role', v_role)
  );
END;
$$;

CREATE FUNCTION public.set_product_purchasable(
  p_product_id uuid,
  p_is_purchasable boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_product_type public.product_type;
  v_compliance_status public.compliance_status;
BEGIN
  IF NOT private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Catalog management role required';
  END IF;

  SELECT product.product_type, controls.compliance_status
  INTO v_product_type, v_compliance_status
  FROM public.products AS product
  JOIN public.product_sales_controls AS controls ON controls.product_id = product.id
  WHERE product.id = p_product_id
  FOR UPDATE OF controls;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  IF v_product_type = 'fragrance'
     AND p_is_purchasable
     AND (
       NOT private.current_user_has_any_role(ARRAY['owner']::public.app_role[])
       OR v_compliance_status <> 'approved'
     ) THEN
    RAISE EXCEPTION 'Fragrance purchase requires owner approval and compliance';
  END IF;

  UPDATE public.product_sales_controls
  SET is_purchasable = p_is_purchasable
  WHERE product_id = p_product_id;

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    'product_purchase_setting_changed',
    'product',
    p_product_id::text,
    jsonb_build_object('is_purchasable', p_is_purchasable)
  );
END;
$$;

CREATE FUNCTION public.record_fragrance_compliance(
  p_product_id uuid,
  p_approved boolean,
  p_compliance_reference text,
  p_confirmation boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_product_type public.product_type;
BEGIN
  IF NOT private.current_user_has_any_role(ARRAY['owner']::public.app_role[]) THEN
    RAISE EXCEPTION 'Owner role required';
  END IF;

  IF p_approved IS NULL THEN
    RAISE EXCEPTION 'Compliance approval state is required';
  END IF;

  IF p_approved AND (
    p_confirmation IS DISTINCT FROM true
    OR length(btrim(COALESCE(p_compliance_reference, ''))) NOT BETWEEN 1 AND 240
  ) THEN
    RAISE EXCEPTION 'Explicit compliance confirmation and reference are required';
  END IF;

  SELECT product_type INTO v_product_type
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fragrance product not found';
  END IF;

  IF v_product_type <> 'fragrance' THEN
    RAISE EXCEPTION 'Fragrance product not found';
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    CASE
      WHEN p_approved THEN 'fragrance_compliance_approved'
      ELSE 'fragrance_compliance_revoked'
    END,
    'product',
    p_product_id::text,
    jsonb_build_object(
      'fragrance_compliance_ref',
      NULLIF(btrim(COALESCE(p_compliance_reference, '')), ''),
      'explicit_confirmation',
      p_confirmation IS TRUE
    )
  );

  UPDATE public.product_sales_controls
  SET compliance_status = CASE
        WHEN p_approved THEN 'approved'::public.compliance_status
        ELSE 'pending'::public.compliance_status
      END,
      compliance_reference = CASE
        WHEN p_approved THEN btrim(p_compliance_reference)
        ELSE NULL
      END,
      approved_by = CASE WHEN p_approved THEN auth.uid() ELSE NULL END,
      approved_at = CASE WHEN p_approved THEN now() ELSE NULL END,
      is_purchasable = CASE WHEN p_approved THEN is_purchasable ELSE false END
  WHERE product_id = p_product_id;
END;
$$;

CREATE FUNCTION public.set_fragrance_sales_enabled(
  p_enabled boolean,
  p_compliance_reference text,
  p_confirmation boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.current_user_has_any_role(ARRAY['owner']::public.app_role[]) THEN
    RAISE EXCEPTION 'Owner role required';
  END IF;

  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'Fragrance sales state is required';
  END IF;

  IF p_enabled AND (
    p_confirmation IS DISTINCT FROM true
    OR length(btrim(COALESCE(p_compliance_reference, ''))) NOT BETWEEN 1 AND 240
  ) THEN
    RAISE EXCEPTION 'Explicit compliance confirmation and reference are required';
  END IF;

  IF p_enabled AND NOT EXISTS (
    SELECT 1
    FROM public.products AS product
    JOIN public.product_sales_controls AS controls ON controls.product_id = product.id
    WHERE product.product_type = 'fragrance'
      AND controls.compliance_status = 'approved'
      AND controls.is_purchasable
  ) THEN
    RAISE EXCEPTION 'At least one compliant, purchasable fragrance is required';
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    CASE WHEN p_enabled THEN 'fragrance_sales_enabled' ELSE 'fragrance_sales_disabled' END,
    'site_settings',
    '1',
    jsonb_build_object(
      'fragrance_compliance_ref',
      NULLIF(btrim(COALESCE(p_compliance_reference, '')), ''),
      'explicit_confirmation',
      p_confirmation IS TRUE
    )
  );

  UPDATE public.site_settings
  SET fragrance_sales_enabled = p_enabled
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Site settings are not initialized';
  END IF;
END;
$$;

CREATE FUNCTION public.adjust_inventory(
  p_variant_id uuid,
  p_on_hand_delta integer,
  p_reason text,
  p_reference text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_variant_id uuid;
BEGIN
  IF NOT private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Inventory management role required';
  END IF;

  IF p_on_hand_delta = 0
     OR length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'A non-zero adjustment and reason are required';
  END IF;

  UPDATE public.inventory_items
  SET on_hand = on_hand + p_on_hand_delta
  WHERE variant_id = p_variant_id
  RETURNING variant_id INTO v_variant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory item not found';
  END IF;

  INSERT INTO public.inventory_movements (
    variant_id,
    on_hand_delta,
    reason,
    reference,
    changed_by
  )
  VALUES (
    p_variant_id,
    p_on_hand_delta,
    btrim(p_reason),
    p_reference,
    auth.uid()
  );

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    'inventory_adjusted',
    'product_variant',
    p_variant_id::text,
    jsonb_build_object(
      'on_hand_delta',
      p_on_hand_delta,
      'reason',
      btrim(p_reason),
      'reference',
      p_reference
    )
  );
END;
$$;

CREATE FUNCTION public.join_waitlist(
  p_email text,
  p_locale text,
  p_consented boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
BEGIN
  IF p_consented IS DISTINCT FROM true
     OR p_locale IS NULL
     OR p_locale NOT IN ('ar', 'en')
     OR length(v_email) NOT BETWEEN 3 AND 320
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Valid email, locale, and explicit consent are required';
  END IF;

  INSERT INTO public.waitlist_subscribers (email, locale, consented_at)
  VALUES (v_email, p_locale, now())
  ON CONFLICT (email) DO NOTHING;
END;
$$;

CREATE FUNCTION public.create_order(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_shipping_address jsonb,
  p_locale text,
  p_items jsonb,
  p_discount_code text DEFAULT NULL
)
RETURNS TABLE (
  order_number text,
  order_status public.order_status,
  total_piasters bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing_order public.orders%ROWTYPE;
  v_settings public.site_settings%ROWTYPE;
  v_discount public.discount_codes%ROWTYPE;
  v_requested_item record;
  v_variant record;
  v_shipping_zone public.shipping_zones%ROWTYPE;
  v_order_items jsonb := '[]'::jsonb;
  v_item_count integer;
  v_locked_count integer;
  v_subtotal bigint := 0;
  v_discount_piasters bigint := 0;
  v_shipping_piasters bigint;
  v_total bigint;
  v_email text;
  v_normalized_phone text;
  v_order_id uuid;
  v_order_number text;
  v_code text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Order creation is available to the trusted server only';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Order line items are invalid';
  END IF;

  IF jsonb_typeof(p_shipping_address) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Shipping address is invalid';
  END IF;

  IF p_idempotency_key IS NULL
     OR length(btrim(COALESCE(p_customer_name, ''))) NOT BETWEEN 2 AND 160
     OR length(btrim(COALESCE(p_customer_phone, ''))) NOT BETWEEN 7 AND 40
     OR p_locale IS NULL
     OR p_locale NOT IN ('ar', 'en')
     OR length(btrim(COALESCE(p_shipping_address->>'address_line_1', ''))) NOT BETWEEN 1 AND 300
     OR length(btrim(COALESCE(p_shipping_address->>'city', ''))) NOT BETWEEN 1 AND 160
     OR length(btrim(COALESCE(p_shipping_address->>'governorate_code', ''))) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Order details are invalid';
  END IF;

  v_normalized_phone := private.normalize_phone(p_customer_phone);
  IF length(v_normalized_phone) NOT BETWEEN 7 AND 15 THEN
    RAISE EXCEPTION 'Customer phone number is invalid';
  END IF;

  v_email := NULLIF(lower(btrim(COALESCE(p_customer_email, ''))), '');
  IF v_email IS NOT NULL AND (
    length(v_email) > 320
    OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ) THEN
    RAISE EXCEPTION 'Customer email is invalid';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS item(value)
    WHERE jsonb_typeof(item.value) IS DISTINCT FROM 'object'
      OR COALESCE(item.value->>'variant_id', '') !~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR COALESCE(item.value->>'quantity', '') !~ '^[1-9][0-9]*$'
      OR (item.value->>'quantity')::integer > 99
  ) THEN
    RAISE EXCEPTION 'Order line items are invalid';
  END IF;

  SELECT count(DISTINCT (item.value->>'variant_id')::uuid)::integer
  INTO v_item_count
  FROM jsonb_array_elements(p_items) AS item(value);

  IF v_item_count <> jsonb_array_length(p_items) THEN
    RAISE EXCEPTION 'Each product variant must appear once in the cart';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  SELECT * INTO v_existing_order
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_order.customer_phone_normalized <> v_normalized_phone THEN
      RAISE EXCEPTION 'Idempotency key is already associated with another order';
    END IF;

    RETURN QUERY
    SELECT v_existing_order.order_number,
           v_existing_order.status,
           v_existing_order.total_piasters;
    RETURN;
  END IF;

  SELECT * INTO v_settings
  FROM public.site_settings
  WHERE id = 1
  FOR SHARE;
  IF NOT FOUND OR NOT v_settings.cod_enabled OR v_settings.maintenance_mode THEN
    RAISE EXCEPTION 'Cash on delivery is not enabled';
  END IF;

  PERFORM inventory.variant_id
  FROM public.inventory_items AS inventory
  JOIN (
    SELECT requested.variant_id
    FROM jsonb_to_recordset(p_items) AS requested(
      variant_id uuid,
      quantity integer
    )
  ) AS requested_items ON requested_items.variant_id = inventory.variant_id
  ORDER BY inventory.variant_id
  FOR UPDATE OF inventory;

  GET DIAGNOSTICS v_locked_count = ROW_COUNT;
  IF v_locked_count <> v_item_count THEN
    RAISE EXCEPTION 'One or more product variants are unavailable';
  END IF;

  FOR v_requested_item IN
    SELECT requested.variant_id, requested.quantity
    FROM jsonb_to_recordset(p_items) AS requested(
      variant_id uuid,
      quantity integer
    )
    ORDER BY requested.variant_id
  LOOP
    SELECT
      product.id AS product_id,
      product.product_type,
      product.status AS product_status,
      product.name_ar,
      product.name_en,
      controls.is_purchasable,
      controls.compliance_status,
      variant.id AS variant_id,
      variant.sku,
      variant.price_piasters,
      variant.size_label,
      variant.volume_ml,
      variant.attributes,
      inventory.on_hand,
      inventory.reserved
    INTO v_variant
    FROM public.product_variants AS variant
    JOIN public.products AS product ON product.id = variant.product_id
    JOIN public.product_sales_controls AS controls ON controls.product_id = product.id
    JOIN public.inventory_items AS inventory ON inventory.variant_id = variant.id
    WHERE variant.id = v_requested_item.variant_id
      AND variant.is_active
    FOR UPDATE OF controls;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'A product in the cart is not available for purchase';
    END IF;

    IF v_variant.product_status <> 'published'
       OR NOT v_variant.is_purchasable THEN
      RAISE EXCEPTION 'A product in the cart is not available for purchase';
    END IF;

    IF v_variant.product_type = 'fragrance'
       AND (
         NOT v_settings.fragrance_sales_enabled
         OR v_variant.compliance_status <> 'approved'
       ) THEN
      RAISE EXCEPTION 'Fragrance sales are not enabled for this product';
    END IF;

    IF v_variant.on_hand - v_variant.reserved < v_requested_item.quantity THEN
      RAISE EXCEPTION 'Requested quantity is no longer available';
    END IF;

    v_subtotal := v_subtotal
      + (v_variant.price_piasters * v_requested_item.quantity);

    v_order_items := v_order_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_variant.product_id,
        'variant_id', v_variant.variant_id,
        'sku', v_variant.sku,
        'product_name_ar', v_variant.name_ar,
        'product_name_en', v_variant.name_en,
        'attributes',
          v_variant.attributes
          || jsonb_strip_nulls(jsonb_build_object(
            'size_label', v_variant.size_label,
            'volume_ml', v_variant.volume_ml
          )),
        'quantity', v_requested_item.quantity,
        'unit_price_piasters', v_variant.price_piasters,
        'line_total_piasters',
          (v_variant.price_piasters * v_requested_item.quantity)
      )
    );
  END LOOP;

  SELECT * INTO v_shipping_zone
  FROM public.shipping_zones
  WHERE governorate_code = lower(btrim(p_shipping_address->>'governorate_code'))
    AND is_active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery is not configured for the selected area';
  END IF;
  v_shipping_piasters := v_shipping_zone.fee_piasters;

  v_code := NULLIF(upper(btrim(COALESCE(p_discount_code, ''))), '');
  IF v_code IS NOT NULL THEN
    SELECT * INTO v_discount
    FROM public.discount_codes
    WHERE code = v_code
    FOR UPDATE;

    IF NOT FOUND
       OR NOT v_discount.is_active
       OR (v_discount.starts_at IS NOT NULL AND v_discount.starts_at > now())
       OR (v_discount.ends_at IS NOT NULL AND v_discount.ends_at <= now())
       OR (
         v_discount.usage_limit IS NOT NULL
         AND v_discount.usage_count >= v_discount.usage_limit
       )
       OR v_subtotal < v_discount.minimum_subtotal_piasters THEN
      RAISE EXCEPTION 'Discount code is not valid for this order';
    END IF;

    IF v_discount.discount_type = 'fixed_piasters' THEN
      v_discount_piasters := LEAST(v_subtotal, v_discount.value);
    ELSE
      v_discount_piasters :=
        (v_subtotal / 10000) * v_discount.value
        + ((v_subtotal % 10000) * v_discount.value) / 10000;
    END IF;

    IF v_discount.max_discount_piasters IS NOT NULL THEN
      v_discount_piasters := LEAST(
        v_discount_piasters,
        v_discount.max_discount_piasters
      );
    END IF;
  END IF;

  v_total := v_subtotal - v_discount_piasters + v_shipping_piasters;
  v_order_number := 'LOT-' || upper(
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
  );

  INSERT INTO public.orders (
    order_number,
    idempotency_key,
    customer_name,
    customer_phone,
    customer_email,
    shipping_address,
    locale,
    status,
    payment_method,
    payment_status,
    shipment_status,
    subtotal_piasters,
    discount_piasters,
    shipping_piasters,
    total_piasters,
    discount_code_id,
    discount_code_snapshot
  )
  VALUES (
    v_order_number,
    p_idempotency_key,
    btrim(p_customer_name),
    btrim(p_customer_phone),
    v_email,
    p_shipping_address,
    p_locale,
    'pending_confirmation',
    'cod',
    'pending',
    'not_fulfilled',
    v_subtotal,
    v_discount_piasters,
    v_shipping_piasters,
    v_total,
    CASE WHEN v_code IS NULL THEN NULL ELSE v_discount.id END,
    v_code
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_items (
    order_id,
    product_id,
    variant_id,
    sku_snapshot,
    product_name_ar_snapshot,
    product_name_en_snapshot,
    attributes_snapshot,
    quantity,
    unit_price_piasters,
    line_total_piasters
  )
  SELECT
    v_order_id,
    item.product_id,
    item.variant_id,
    item.sku,
    item.product_name_ar,
    item.product_name_en,
    item.attributes,
    item.quantity,
    item.unit_price_piasters,
    item.line_total_piasters
  FROM jsonb_to_recordset(v_order_items) AS item(
    product_id uuid,
    variant_id uuid,
    sku text,
    product_name_ar text,
    product_name_en text,
    attributes jsonb,
    quantity integer,
    unit_price_piasters bigint,
    line_total_piasters bigint
  );

  FOR v_requested_item IN
    SELECT requested.variant_id, requested.quantity
    FROM jsonb_to_recordset(p_items) AS requested(
      variant_id uuid,
      quantity integer
    )
    ORDER BY requested.variant_id
  LOOP
    UPDATE public.inventory_items
    SET reserved = reserved + v_requested_item.quantity
    WHERE variant_id = v_requested_item.variant_id;

    INSERT INTO public.inventory_movements (
      variant_id,
      order_id,
      reserved_delta,
      reason
    )
    VALUES (
      v_requested_item.variant_id,
      v_order_id,
      v_requested_item.quantity,
      'order_reservation'
    );
  END LOOP;

  IF v_code IS NOT NULL AND v_discount_piasters > 0 THEN
    INSERT INTO public.discount_redemptions (
      discount_code_id,
      order_id,
      amount_piasters
    )
    VALUES (v_discount.id, v_order_id, v_discount_piasters);

    UPDATE public.discount_codes
    SET usage_count = usage_count + 1
    WHERE id = v_discount.id;
  END IF;

  INSERT INTO public.order_status_history (order_id, to_status)
  VALUES (v_order_id, 'pending_confirmation');

  RETURN QUERY
  SELECT v_order_number, 'pending_confirmation'::public.order_status, v_total;
END;
$$;

CREATE FUNCTION public.track_order(
  p_order_number text,
  p_customer_phone text
)
RETURNS TABLE (
  order_number text,
  status public.order_status,
  payment_status public.payment_status,
  shipment_status public.shipment_status,
  last_updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    orders.order_number,
    orders.status,
    orders.payment_status,
    orders.shipment_status,
    orders.updated_at
  FROM public.orders AS orders
  WHERE orders.order_number = upper(btrim(COALESCE(p_order_number, '')))
    AND orders.customer_phone_normalized = private.normalize_phone(p_customer_phone)
  LIMIT 1;
$$;

CREATE FUNCTION public.transition_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
  v_allowed boolean := false;
BEGIN
  IF NOT private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Order fulfillment role required';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_allowed :=
    (v_order.status = 'pending_confirmation'
      AND p_new_status IN ('confirmed', 'cancelled'))
    OR (v_order.status = 'confirmed'
      AND p_new_status IN ('processing', 'cancelled'))
    OR (v_order.status = 'processing'
      AND p_new_status IN ('shipped', 'cancelled'))
    OR (v_order.status = 'shipped' AND p_new_status = 'delivered')
    OR (v_order.status = 'delivered' AND p_new_status = 'returned');

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid order status transition';
  END IF;

  IF p_new_status = 'cancelled' THEN
    FOR v_item IN
      SELECT item.variant_id, item.quantity
      FROM public.order_items AS item
      WHERE item.order_id = p_order_id
      ORDER BY item.variant_id
    LOOP
      UPDATE public.inventory_items
      SET reserved = reserved - v_item.quantity
      WHERE variant_id = v_item.variant_id
        AND reserved >= v_item.quantity;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Reserved inventory is inconsistent for this order';
      END IF;

      INSERT INTO public.inventory_movements (
        variant_id,
        order_id,
        reserved_delta,
        reason,
        changed_by
      )
      VALUES (
        v_item.variant_id,
        p_order_id,
        -v_item.quantity,
        'order_cancelled',
        auth.uid()
      );
    END LOOP;
  ELSIF p_new_status = 'shipped' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.shipments
      WHERE order_id = p_order_id
    ) THEN
      RAISE EXCEPTION 'Shipment details must be recorded before dispatch';
    END IF;

    FOR v_item IN
      SELECT item.variant_id, item.quantity
      FROM public.order_items AS item
      WHERE item.order_id = p_order_id
      ORDER BY item.variant_id
    LOOP
      UPDATE public.inventory_items
      SET on_hand = on_hand - v_item.quantity,
          reserved = reserved - v_item.quantity
      WHERE variant_id = v_item.variant_id
        AND on_hand >= v_item.quantity
        AND reserved >= v_item.quantity;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Reserved inventory is inconsistent for this order';
      END IF;

      INSERT INTO public.inventory_movements (
        variant_id,
        order_id,
        on_hand_delta,
        reserved_delta,
        reason,
        changed_by
      )
      VALUES (
        v_item.variant_id,
        p_order_id,
        -v_item.quantity,
        -v_item.quantity,
        'order_shipped',
        auth.uid()
      );
    END LOOP;
  END IF;

  UPDATE public.orders
  SET status = p_new_status,
      shipment_status = CASE p_new_status
        WHEN 'shipped' THEN 'shipped'::public.shipment_status
        WHEN 'delivered' THEN 'delivered'::public.shipment_status
        WHEN 'cancelled' THEN 'cancelled'::public.shipment_status
        WHEN 'returned' THEN 'returned'::public.shipment_status
        ELSE shipment_status
      END
  WHERE id = p_order_id;

  UPDATE public.shipments
  SET status = CASE p_new_status
        WHEN 'shipped' THEN 'shipped'::public.shipment_status
        WHEN 'delivered' THEN 'delivered'::public.shipment_status
        WHEN 'cancelled' THEN 'cancelled'::public.shipment_status
        WHEN 'returned' THEN 'returned'::public.shipment_status
        ELSE status
      END,
      shipped_at = CASE
        WHEN p_new_status = 'shipped' THEN COALESCE(shipped_at, now())
        ELSE shipped_at
      END,
      delivered_at = CASE
        WHEN p_new_status = 'delivered' THEN COALESCE(delivered_at, now())
        ELSE delivered_at
      END,
      updated_by = auth.uid()
  WHERE order_id = p_order_id;

  INSERT INTO public.order_status_history (
    order_id,
    from_status,
    to_status,
    reason,
    changed_by
  )
  VALUES (
    p_order_id,
    v_order.status,
    p_new_status,
    NULLIF(btrim(COALESCE(p_reason, '')), ''),
    auth.uid()
  );

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    'order_status_changed',
    'order',
    p_order_id::text,
    jsonb_build_object(
      'from_status', v_order.status,
      'to_status', p_new_status,
      'reason', NULLIF(btrim(COALESCE(p_reason, '')), '')
    )
  );
END;
$$;

CREATE FUNCTION public.set_shipment_tracking(
  p_order_id uuid,
  p_carrier_code text,
  p_tracking_number text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order_status public.order_status;
BEGIN
  IF NOT private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Order fulfillment role required';
  END IF;

  SELECT status INTO v_order_status
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order_status NOT IN ('confirmed', 'processing') THEN
    RAISE EXCEPTION 'Shipment tracking can only be set for confirmed orders';
  END IF;

  INSERT INTO public.shipments (
    order_id,
    carrier_code,
    tracking_number,
    status,
    updated_by
  )
  VALUES (
    p_order_id,
    NULLIF(btrim(COALESCE(p_carrier_code, '')), ''),
    NULLIF(btrim(COALESCE(p_tracking_number, '')), ''),
    'ready',
    auth.uid()
  )
  ON CONFLICT (order_id)
  DO UPDATE SET
    carrier_code = EXCLUDED.carrier_code,
    tracking_number = EXCLUDED.tracking_number,
    updated_by = auth.uid();

  UPDATE public.orders
  SET shipment_status = 'ready'
  WHERE id = p_order_id
    AND shipment_status = 'not_fulfilled';

  INSERT INTO public.audit_logs (
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  VALUES (
    auth.uid(),
    'shipment_tracking_updated',
    'order',
    p_order_id::text,
    jsonb_build_object('carrier_code', p_carrier_code)
  );
END;
$$;

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_sales_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homepage_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_content_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faq_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navigation_menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navigation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trust_pillars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipping_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_profiles_read_self_or_support
ON public.user_profiles
FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR private.current_user_has_any_role(ARRAY['owner']::public.app_role[])
);

CREATE POLICY user_profiles_insert_self
ON public.user_profiles
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY user_profiles_update_self
ON public.user_profiles
FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY customer_profiles_read_self_or_support
ON public.customer_profiles
FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR private.current_user_has_any_role(ARRAY['owner', 'support']::public.app_role[])
);

CREATE POLICY customer_profiles_insert_self
ON public.customer_profiles
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY customer_profiles_update_self
ON public.customer_profiles
FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY user_roles_read_self_or_owner
ON public.user_roles
FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR private.current_user_has_any_role(ARRAY['owner']::public.app_role[])
);

CREATE POLICY site_settings_public_read
ON public.site_settings
FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY site_settings_owner_update
ON public.site_settings
FOR UPDATE TO authenticated
USING (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]))
WITH CHECK (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]));

CREATE POLICY media_assets_published_read
ON public.media_assets
FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.product_media AS product_media
    JOIN public.products AS product ON product.id = product_media.product_id
    WHERE product_media.media_asset_id = media_assets.id
      AND product.status = 'published'
  )
  OR EXISTS (
    SELECT 1
    FROM public.categories AS category
    WHERE category.image_asset_id = media_assets.id
      AND category.status = 'published'
  )
  OR EXISTS (
    SELECT 1
    FROM public.collections AS collection
    WHERE collection.image_asset_id = media_assets.id
      AND collection.status = 'published'
  )
  OR EXISTS (
    SELECT 1
    FROM public.cms_content_blocks AS block
    WHERE block.media_asset_id = media_assets.id
      AND (
        EXISTS (
          SELECT 1 FROM public.content_pages AS page
          WHERE page.id = block.page_id AND page.status = 'published'
        )
        OR EXISTS (
          SELECT 1 FROM public.homepage_sections AS section
          WHERE section.id = block.homepage_section_id
            AND section.status = 'published'
        )
      )
  )
  OR EXISTS (
    SELECT 1
    FROM public.site_settings AS settings
    WHERE settings.logo_asset_id = media_assets.id
  )
);

CREATE POLICY media_assets_admin_all
ON public.media_assets
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY categories_public_read
ON public.categories
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY categories_catalog_all
ON public.categories
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY products_public_read
ON public.products
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY products_catalog_all
ON public.products
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY product_controls_admin_read
ON public.product_sales_controls
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY product_categories_published_read
ON public.product_categories
FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.products AS product
    WHERE product.id = product_categories.product_id
      AND product.status = 'published'
  )
  AND EXISTS (
    SELECT 1 FROM public.categories AS category
    WHERE category.id = product_categories.category_id
      AND category.status = 'published'
  )
);

CREATE POLICY product_categories_catalog_all
ON public.product_categories
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY product_variants_published_read
ON public.product_variants
FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.products AS product
    WHERE product.id = product_variants.product_id
      AND product.status = 'published'
  )
);

CREATE POLICY product_variants_catalog_all
ON public.product_variants
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY inventory_items_admin_read
ON public.inventory_items
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager', 'fulfillment_operator']::public.app_role[]
  )
);

CREATE POLICY inventory_costs_owner_all
ON public.inventory_costs
FOR ALL TO authenticated
USING (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]))
WITH CHECK (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]));

CREATE POLICY product_media_published_read
ON public.product_media
FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.products AS product
    WHERE product.id = product_media.product_id
      AND product.status = 'published'
  )
);

CREATE POLICY product_media_catalog_all
ON public.product_media
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY collections_published_read
ON public.collections
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY collections_catalog_all
ON public.collections
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY collection_products_published_read
ON public.collection_products
FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.collections AS collection
    WHERE collection.id = collection_products.collection_id
      AND collection.status = 'published'
  )
  AND EXISTS (
    SELECT 1 FROM public.products AS product
    WHERE product.id = collection_products.product_id
      AND product.status = 'published'
  )
);

CREATE POLICY collection_products_catalog_all
ON public.collection_products
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY homepage_sections_published_read
ON public.homepage_sections
FOR SELECT TO anon, authenticated
USING (
  status = 'published'
  AND (starts_at IS NULL OR starts_at <= now())
  AND (ends_at IS NULL OR ends_at > now())
);

CREATE POLICY homepage_sections_catalog_all
ON public.homepage_sections
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY content_pages_published_read
ON public.content_pages
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY content_pages_catalog_all
ON public.content_pages
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY cms_blocks_published_read
ON public.cms_content_blocks
FOR SELECT TO anon, authenticated
USING (
  (
    page_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.content_pages AS page
      WHERE page.id = cms_content_blocks.page_id
        AND page.status = 'published'
    )
  )
  OR (
    homepage_section_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.homepage_sections AS section
      WHERE section.id = cms_content_blocks.homepage_section_id
        AND section.status = 'published'
        AND (section.starts_at IS NULL OR section.starts_at <= now())
        AND (section.ends_at IS NULL OR section.ends_at > now())
    )
  )
);

CREATE POLICY cms_blocks_catalog_all
ON public.cms_content_blocks
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY faq_items_published_read
ON public.faq_items
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY faq_items_catalog_all
ON public.faq_items
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY navigation_menus_published_read
ON public.navigation_menus
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY navigation_menus_catalog_all
ON public.navigation_menus
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY navigation_items_published_read
ON public.navigation_items
FOR SELECT TO anon, authenticated
USING (
  status = 'published'
  AND EXISTS (
    SELECT 1 FROM public.navigation_menus AS menu
    WHERE menu.id = navigation_items.menu_id
      AND menu.status = 'published'
  )
);

CREATE POLICY navigation_items_catalog_all
ON public.navigation_items
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY announcements_published_read
ON public.announcements
FOR SELECT TO anon, authenticated
USING (
  status = 'published'
  AND (starts_at IS NULL OR starts_at <= now())
  AND (ends_at IS NULL OR ends_at > now())
);

CREATE POLICY announcements_catalog_all
ON public.announcements
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY trust_pillars_published_read
ON public.trust_pillars
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY trust_pillars_catalog_all
ON public.trust_pillars
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY social_links_published_read
ON public.social_links
FOR SELECT TO anon, authenticated
USING (status = 'published');

CREATE POLICY social_links_catalog_all
ON public.social_links
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY shipping_zones_active_read
ON public.shipping_zones
FOR SELECT TO anon, authenticated
USING (is_active);

CREATE POLICY shipping_zones_owner_all
ON public.shipping_zones
FOR ALL TO authenticated
USING (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]))
WITH CHECK (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]));

CREATE POLICY discount_codes_admin_all
ON public.discount_codes
FOR ALL TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
)
WITH CHECK (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY waitlist_support_read
ON public.waitlist_subscribers
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'support']::public.app_role[]
  )
);

CREATE POLICY orders_operations_read
ON public.orders
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator', 'support']::public.app_role[]
  )
);

CREATE POLICY order_items_operations_read
ON public.order_items
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator', 'support']::public.app_role[]
  )
);

CREATE POLICY inventory_movements_operations_read
ON public.inventory_movements
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager', 'fulfillment_operator']::public.app_role[]
  )
);

CREATE POLICY discount_redemptions_owner_read
ON public.discount_redemptions
FOR SELECT TO authenticated
USING (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]));

CREATE POLICY shipments_operations_read
ON public.shipments
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator']::public.app_role[]
  )
);

CREATE POLICY order_status_history_operations_read
ON public.order_status_history
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator', 'support']::public.app_role[]
  )
);

CREATE POLICY business_expenses_owner_all
ON public.business_expenses
FOR ALL TO authenticated
USING (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]))
WITH CHECK (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]));

CREATE POLICY audit_logs_owner_read
ON public.audit_logs
FOR SELECT TO authenticated
USING (private.current_user_has_any_role(ARRAY['owner']::public.app_role[]));

CREATE VIEW public.storefront_products
WITH (security_barrier = true)
AS
SELECT
  product.id,
  product.slug,
  product.product_type AS department,
  product.name_ar,
  product.name_en,
  product.description_ar,
  product.description_en,
  product.product_details,
  COALESCE(controls.is_purchasable, false)
    AND (
      product.product_type <> 'fragrance'
      OR (
        controls.compliance_status = 'approved'
        AND COALESCE(settings.fragrance_sales_enabled, false)
      )
    ) AS can_purchase,
  product.created_at,
  product.updated_at
FROM public.products AS product
LEFT JOIN public.product_sales_controls AS controls
  ON controls.product_id = product.id
LEFT JOIN public.site_settings AS settings
  ON settings.id = 1
WHERE product.status = 'published';

REVOKE ALL ON TABLE
  public.user_profiles,
  public.customer_profiles,
  public.user_roles,
  public.site_settings,
  public.media_assets,
  public.categories,
  public.products,
  public.product_sales_controls,
  public.product_categories,
  public.product_variants,
  public.inventory_items,
  public.inventory_costs,
  public.product_media,
  public.collections,
  public.collection_products,
  public.homepage_sections,
  public.content_pages,
  public.cms_content_blocks,
  public.faq_items,
  public.navigation_menus,
  public.navigation_items,
  public.announcements,
  public.trust_pillars,
  public.social_links,
  public.shipping_zones,
  public.discount_codes,
  public.waitlist_subscribers,
  public.orders,
  public.order_items,
  public.inventory_movements,
  public.discount_redemptions,
  public.shipments,
  public.order_status_history,
  public.payment_webhook_events,
  public.business_expenses,
  public.audit_logs,
  public.storefront_products
FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE
  public.user_profiles,
  public.customer_profiles,
  public.user_roles,
  public.site_settings,
  public.media_assets,
  public.categories,
  public.products,
  public.product_sales_controls,
  public.product_categories,
  public.product_variants,
  public.inventory_items,
  public.inventory_costs,
  public.product_media,
  public.collections,
  public.collection_products,
  public.homepage_sections,
  public.content_pages,
  public.cms_content_blocks,
  public.faq_items,
  public.navigation_menus,
  public.navigation_items,
  public.announcements,
  public.trust_pillars,
  public.social_links,
  public.shipping_zones,
  public.discount_codes,
  public.waitlist_subscribers,
  public.orders,
  public.order_items,
  public.inventory_movements,
  public.discount_redemptions,
  public.shipments,
  public.order_status_history,
  public.payment_webhook_events,
  public.business_expenses,
  public.audit_logs,
  public.storefront_products
TO service_role;

GRANT SELECT ON
  public.site_settings,
  public.media_assets,
  public.categories,
  public.products,
  public.product_categories,
  public.product_variants,
  public.product_media,
  public.collections,
  public.collection_products,
  public.homepage_sections,
  public.content_pages,
  public.cms_content_blocks,
  public.faq_items,
  public.navigation_menus,
  public.navigation_items,
  public.announcements,
  public.trust_pillars,
  public.social_links,
  public.shipping_zones,
  public.storefront_products
TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.user_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.customer_profiles TO authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.categories, public.product_categories,
   public.product_media, public.collections, public.collection_products,
   public.homepage_sections, public.content_pages, public.cms_content_blocks,
   public.faq_items, public.navigation_menus, public.navigation_items,
   public.announcements, public.trust_pillars, public.social_links
TO authenticated;

GRANT SELECT ON public.products TO authenticated;

GRANT INSERT (
  slug,
  product_type,
  name_ar,
  name_en,
  description_ar,
  description_en,
  product_details,
  status,
  created_by
)
ON public.products TO authenticated;

GRANT UPDATE (
  slug,
  name_ar,
  name_en,
  description_ar,
  description_en,
  product_details,
  status
)
ON public.products TO authenticated;

GRANT SELECT ON public.product_variants TO authenticated;
GRANT INSERT (
  product_id,
  sku,
  size_label,
  volume_ml,
  price_piasters,
  attributes,
  is_active
)
ON public.product_variants TO authenticated;
GRANT UPDATE (
  sku,
  size_label,
  volume_ml,
  price_piasters,
  attributes,
  is_active
)
ON public.product_variants TO authenticated;

GRANT SELECT ON public.product_sales_controls TO authenticated;
GRANT SELECT ON public.inventory_items, public.inventory_movements
TO authenticated;
GRANT SELECT, DELETE ON public.media_assets TO authenticated;
GRANT INSERT (
  storage_path,
  original_name,
  mime_type,
  file_size_bytes,
  alt_ar,
  alt_en
)
ON public.media_assets TO authenticated;
GRANT UPDATE (alt_ar, alt_en) ON public.media_assets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventory_costs TO authenticated;

GRANT UPDATE (
  brand_name_ar,
  brand_name_en,
  tagline_ar,
  tagline_en,
  logo_asset_id,
  contact_email,
  contact_phone,
  contact_address_ar,
  contact_address_en,
  cod_enabled,
  online_payments_enabled,
  maintenance_mode,
  show_prices,
  legal_draft_notice_enabled
)
ON public.site_settings TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipping_zones TO authenticated;
GRANT SELECT, DELETE ON public.discount_codes TO authenticated;
GRANT INSERT (
  code,
  discount_type,
  value,
  max_discount_piasters,
  minimum_subtotal_piasters,
  usage_limit,
  starts_at,
  ends_at,
  is_active,
  created_by
)
ON public.discount_codes TO authenticated;
GRANT UPDATE (
  code,
  discount_type,
  value,
  max_discount_piasters,
  minimum_subtotal_piasters,
  usage_limit,
  starts_at,
  ends_at,
  is_active
)
ON public.discount_codes TO authenticated;
GRANT SELECT ON public.waitlist_subscribers TO authenticated;
GRANT SELECT ON public.orders, public.order_items TO authenticated;
GRANT SELECT ON public.discount_redemptions TO authenticated;
GRANT SELECT ON public.shipments, public.order_status_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_expenses TO authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'lotus-storefront-media',
  'lotus-storefront-media',
  true,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY lotus_media_authenticated_list
ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'lotus-storefront-media'
  AND private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY lotus_media_admin_upload
ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'lotus-storefront-media'
  AND private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
);

CREATE POLICY lotus_media_admin_update_unreferenced
ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'lotus-storefront-media'
  AND private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.media_assets AS asset
    WHERE asset.storage_path = storage.objects.name
  )
)
WITH CHECK (
  bucket_id = 'lotus-storefront-media'
  AND private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.media_assets AS asset
    WHERE asset.storage_path = storage.objects.name
  )
);

CREATE POLICY lotus_media_admin_delete_unreferenced
ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'lotus-storefront-media'
  AND private.current_user_has_any_role(
    ARRAY['owner', 'catalog_manager']::public.app_role[]
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.media_assets AS asset
    WHERE asset.storage_path = storage.objects.name
  )
);

REVOKE EXECUTE ON FUNCTION private.current_user_has_any_role(public.app_role[])
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.normalize_phone(text)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.jsonb_has_html_key(jsonb)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.jsonb_has_unsafe_url(jsonb)
FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.track_order(text, text)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.join_waitlist(text, text, boolean)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_order(
  uuid,
  text,
  text,
  text,
  jsonb,
  text,
  jsonb,
  text
)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.assign_admin_role(uuid, public.app_role)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.remove_admin_role(uuid)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_product_purchasable(uuid, boolean)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_fragrance_compliance(
  uuid,
  boolean,
  text,
  boolean
)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_fragrance_sales_enabled(
  boolean,
  text,
  boolean
)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.adjust_inventory(uuid, integer, text, text)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.transition_order_status(
  uuid,
  public.order_status,
  text
)
FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_shipment_tracking(uuid, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION private.current_user_has_any_role(public.app_role[])
TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.normalize_phone(text)
TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.jsonb_has_html_key(jsonb)
TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.jsonb_has_unsafe_url(jsonb)
TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.track_order(text, text)
TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_waitlist(text, text, boolean)
TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order(
  uuid,
  text,
  text,
  text,
  jsonb,
  text,
  jsonb,
  text
)
TO service_role;
GRANT EXECUTE ON FUNCTION public.assign_admin_role(uuid, public.app_role)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_admin_role(uuid)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_product_purchasable(uuid, boolean)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_fragrance_compliance(
  uuid,
  boolean,
  text,
  boolean
)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_fragrance_sales_enabled(
  boolean,
  text,
  boolean
)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_inventory(uuid, integer, text, text)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_order_status(
  uuid,
  public.order_status,
  text
)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_shipment_tracking(uuid, text, text)
TO authenticated;

