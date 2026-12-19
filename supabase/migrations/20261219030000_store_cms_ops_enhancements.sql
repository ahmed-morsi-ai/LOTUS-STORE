BEGIN;

ALTER TABLE public.site_settings
  ADD COLUMN whatsapp_number text,
  ADD COLUMN working_hours_ar text,
  ADD COLUMN working_hours_en text,
  ADD COLUMN cod_fee_piasters bigint NOT NULL DEFAULT 0
    CONSTRAINT site_settings_cod_fee_nonnegative
    CHECK (cod_fee_piasters >= 0),
  ADD COLUMN free_shipping_threshold_piasters bigint
    CONSTRAINT site_settings_free_shipping_threshold_nonnegative
    CHECK (
      free_shipping_threshold_piasters IS NULL
      OR free_shipping_threshold_piasters >= 0
    ),
  ADD CONSTRAINT site_settings_whatsapp_number_e164
    CHECK (
      whatsapp_number IS NULL
      OR whatsapp_number ~ '^\+?[1-9][0-9]{7,14}$'
    );

ALTER TABLE public.content_pages
  ADD COLUMN requires_legal_review boolean NOT NULL DEFAULT false;

GRANT UPDATE (
  whatsapp_number,
  working_hours_ar,
  working_hours_en,
  cod_fee_piasters,
  free_shipping_threshold_piasters
)
ON public.site_settings TO authenticated;

ALTER TABLE public.orders
  ADD COLUMN cod_fee_piasters bigint NOT NULL DEFAULT 0
    CONSTRAINT orders_cod_fee_nonnegative
    CHECK (cod_fee_piasters >= 0);

DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT constraint_row.conname
  INTO v_constraint_name
  FROM pg_catalog.pg_constraint AS constraint_row
  WHERE constraint_row.conrelid = 'public.orders'::regclass
    AND constraint_row.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%total_piasters%'
    AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%subtotal_piasters%'
    AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%discount_piasters%'
    AND pg_catalog.pg_get_constraintdef(constraint_row.oid) ILIKE '%shipping_piasters%'
  LIMIT 1;

  IF v_constraint_name IS NULL THEN
    RAISE EXCEPTION 'Could not locate the baseline order total constraint';
  END IF;

  EXECUTE pg_catalog.format(
    'ALTER TABLE public.orders DROP CONSTRAINT %I',
    v_constraint_name
  );
END;
$$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_total_piasters_reconciliation
  CHECK (
    total_piasters =
      subtotal_piasters
      - discount_piasters
      + shipping_piasters
      + cod_fee_piasters
  );

CREATE OR REPLACE FUNCTION public.create_order(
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
  v_cod_fee_piasters bigint;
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
  v_cod_fee_piasters := v_settings.cod_fee_piasters;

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
  IF v_settings.free_shipping_threshold_piasters IS NOT NULL
     AND v_subtotal >= v_settings.free_shipping_threshold_piasters THEN
    v_shipping_piasters := 0;
  END IF;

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

  v_total := v_subtotal - v_discount_piasters
    + v_shipping_piasters + v_cod_fee_piasters;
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
    cod_fee_piasters,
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
    v_cod_fee_piasters,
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

CREATE OR REPLACE FUNCTION public.create_customer_order(
  p_idempotency_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_shipping_address jsonb,
  p_locale text,
  p_items jsonb,
  p_discount_code text,
  p_customer_user_id uuid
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
  v_existing_customer_user_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
    OR p_customer_user_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated customer order is not permitted';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Order idempotency key is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  SELECT orders.customer_user_id
  INTO v_existing_customer_user_id
  FROM public.orders AS orders
  WHERE orders.idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND AND (
    v_existing_customer_user_id IS NULL
    OR v_existing_customer_user_id IS DISTINCT FROM p_customer_user_id
  ) THEN
    RAISE EXCEPTION 'Order account ownership conflict';
  END IF;

  PERFORM public.create_order(
    p_idempotency_key,
    p_customer_name,
    p_customer_phone,
    p_customer_email,
    p_shipping_address,
    p_locale,
    p_items,
    p_discount_code
  );

  UPDATE public.orders
  SET customer_user_id = p_customer_user_id
  WHERE idempotency_key = p_idempotency_key
    AND (
      customer_user_id IS NULL
      OR customer_user_id = p_customer_user_id
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order account ownership conflict';
  END IF;

  RETURN QUERY
  SELECT orders.order_number, orders.status, orders.total_piasters
  FROM public.orders AS orders
  WHERE orders.idempotency_key = p_idempotency_key
    AND orders.customer_user_id = p_customer_user_id;
END;
$$;

DROP FUNCTION IF EXISTS public.track_order(text, text);

CREATE FUNCTION public.track_order(
  p_order_number text,
  p_customer_phone text
)
RETURNS TABLE (
  order_number text,
  status public.order_status,
  payment_status public.payment_status,
  shipment_status public.shipment_status,
  last_updated_at timestamptz,
  carrier_code text,
  tracking_number text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  status_timeline jsonb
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
    orders.updated_at,
    shipments.carrier_code,
    shipments.tracking_number,
    shipments.shipped_at,
    shipments.delivered_at,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'from_status', history.from_status,
            'to_status', history.to_status,
            'created_at', history.created_at
          )
          ORDER BY history.created_at, history.id
        )
        FROM public.order_status_history AS history
        WHERE history.order_id = orders.id
      ),
      '[]'::jsonb
    )
  FROM public.orders AS orders
  LEFT JOIN public.shipments AS shipments
    ON shipments.order_id = orders.id
  WHERE orders.order_number = upper(btrim(COALESCE(p_order_number, '')))
    AND orders.customer_phone_normalized =
      private.normalize_phone(p_customer_phone)
  LIMIT 1;
$$;

CREATE FUNCTION public.get_customer_order_timeline(p_order_number text)
RETURNS TABLE (
  shipment_status public.shipment_status,
  carrier_code text,
  tracking_number text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  status_timeline jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    shipments.status,
    shipments.carrier_code,
    shipments.tracking_number,
    shipments.shipped_at,
    shipments.delivered_at,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'from_status', history.from_status,
            'to_status', history.to_status,
            'created_at', history.created_at
          )
          ORDER BY history.created_at, history.id
        )
        FROM public.order_status_history AS history
        WHERE history.order_id = orders.id
      ),
      '[]'::jsonb
    )
  FROM public.orders AS orders
  LEFT JOIN public.shipments AS shipments
    ON shipments.order_id = orders.id
  WHERE orders.order_number = upper(btrim(COALESCE(p_order_number, '')))
    AND orders.customer_user_id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.create_order(
  uuid,
  text,
  text,
  text,
  jsonb,
  text,
  jsonb,
  text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order(
  uuid,
  text,
  text,
  text,
  jsonb,
  text,
  jsonb,
  text
) TO service_role;

REVOKE ALL ON FUNCTION public.create_customer_order(
  uuid,
  text,
  text,
  text,
  jsonb,
  text,
  jsonb,
  text,
  uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_order(
  uuid,
  text,
  text,
  text,
  jsonb,
  text,
  jsonb,
  text,
  uuid
) TO service_role;

REVOKE ALL ON FUNCTION public.track_order(text, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_order(text, text)
TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_customer_order_timeline(text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_customer_order_timeline(text)
TO authenticated;

COMMIT;
