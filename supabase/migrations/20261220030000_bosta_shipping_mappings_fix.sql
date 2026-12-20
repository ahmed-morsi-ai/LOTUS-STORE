BEGIN;

ALTER TABLE public.shipping_area_mappings
  DROP CONSTRAINT IF EXISTS
    shipping_area_mappings_governorate_code_city_id_zone_id_district_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS shipping_area_mappings_null_safe_unique
  ON public.shipping_area_mappings
  (governorate_code, city_id, zone_id, district_id)
  NULLS NOT DISTINCT;

CREATE POLICY shipping_area_mappings_operations_read
ON public.shipping_area_mappings
FOR SELECT TO authenticated
USING (
  private.current_user_has_any_role(
    ARRAY['owner', 'fulfillment_operator', 'support']::public.app_role[]
  )
);

CREATE INDEX IF NOT EXISTS shipments_external_delivery_id_idx
  ON public.shipments (external_delivery_id)
  WHERE external_delivery_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS shipments_business_reference_idx
  ON public.shipments (business_reference)
  WHERE business_reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS shipment_events_order_created_idx
  ON public.shipment_events (order_id, created_at DESC);

CREATE POLICY shipments_operations_write
ON public.shipments
FOR ALL TO authenticated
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

CREATE OR REPLACE FUNCTION public.process_bosta_shipment_event(
  p_delivery_id text,
  p_tracking_number text,
  p_business_reference text,
  p_state_code text,
  p_state_label text,
  p_event_type text,
  p_event_timestamp text,
  p_cod_piasters bigint,
  p_payload_digest text,
  p_idempotency_key text,
  p_safe_summary jsonb
)
RETURNS TABLE (
  duplicate boolean,
  order_id uuid,
  order_locale text,
  resulting_order_status public.order_status,
  resulting_shipment_status public.shipment_status
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_shipment public.shipments%ROWTYPE;
  v_target_shipment_status public.shipment_status;
  v_target_order_status public.order_status;
  v_item record;
  v_inserted integer;
  v_state integer;
BEGIN
  IF auth.role() <> 'service_role'
     AND NOT private.current_user_has_any_role(
       ARRAY['owner', 'fulfillment_operator']::public.app_role[]
     ) THEN
    RAISE EXCEPTION 'Shipment operations role required';
  END IF;

  IF p_cod_piasters IS NOT NULL AND p_cod_piasters < 0 THEN
    RAISE EXCEPTION 'COD amount cannot be negative';
  END IF;
  IF jsonb_typeof(p_safe_summary) <> 'object' THEN
    RAISE EXCEPTION 'Shipment summary must be an object';
  END IF;

  SELECT * INTO v_order
  FROM public.orders AS orders
  WHERE orders.order_number = p_business_reference
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found for Bosta business reference';
  END IF;

  SELECT * INTO v_shipment
  FROM public.shipments AS shipments
  WHERE shipments.order_id = v_order.id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shipment record not found for Bosta order';
  END IF;
  IF v_shipment.external_delivery_id IS NOT NULL
     AND v_shipment.external_delivery_id <> p_delivery_id THEN
    RAISE EXCEPTION 'Bosta delivery does not match the stored shipment';
  END IF;

  INSERT INTO public.shipment_events (
    shipment_id,
    order_id,
    delivery_id,
    state_code,
    state_label,
    event_type,
    timestamp,
    payload_digest,
    idempotency_key,
    raw_payload
  )
  VALUES (
    v_shipment.id,
    v_order.id,
    p_delivery_id,
    p_state_code,
    p_state_label,
    p_event_type,
    p_event_timestamp,
    p_payload_digest,
    p_idempotency_key,
    p_safe_summary
  )
  ON CONFLICT (idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RETURN QUERY
    SELECT true, v_order.id, v_order.locale, v_order.status, v_order.shipment_status;
    RETURN;
  END IF;

  v_state := p_state_code::integer;
  v_target_shipment_status := CASE
    WHEN v_state IN (10, 11, 25) THEN 'ready'::public.shipment_status
    WHEN v_state IN (20, 21, 22, 30, 40, 41) THEN 'shipped'::public.shipment_status
    WHEN v_state = 45 THEN 'delivered'::public.shipment_status
    WHEN v_state = 46 THEN 'returned'::public.shipment_status
    WHEN v_state IN (23, 24, 47, 60, 100, 101, 102, 103, 104, 105)
      THEN 'exception'::public.shipment_status
    WHEN v_state IN (48, 49) THEN 'cancelled'::public.shipment_status
    ELSE v_order.shipment_status
  END;

  UPDATE public.shipments
  SET provider = 'bosta',
      external_delivery_id = p_delivery_id,
      tracking_number = COALESCE(p_tracking_number, tracking_number),
      business_reference = p_business_reference,
      state_code = p_state_code,
      state_label = p_state_label,
      cod_piasters = COALESCE(p_cod_piasters, cod_piasters),
      raw_status_summary = p_safe_summary,
      last_synced_at = now(),
      status = v_target_shipment_status,
      shipped_at = CASE
        WHEN v_target_shipment_status IN ('shipped', 'delivered')
          THEN COALESCE(shipped_at, now())
        ELSE shipped_at
      END,
      delivered_at = CASE
        WHEN v_target_shipment_status = 'delivered'
          THEN COALESCE(delivered_at, now())
        ELSE delivered_at
      END,
      updated_by = CASE WHEN auth.role() = 'service_role' THEN updated_by ELSE auth.uid() END
  WHERE id = v_shipment.id;

  v_target_order_status := NULL;
  IF v_state = 45 AND v_order.status = 'shipped' THEN
    v_target_order_status := 'delivered';
  ELSIF v_state = 46 AND v_order.status = 'delivered' THEN
    v_target_order_status := 'returned';
  ELSIF v_state IN (48, 49)
        AND v_order.status IN ('pending_confirmation', 'confirmed', 'processing') THEN
    v_target_order_status := 'cancelled';
  END IF;

  IF v_target_order_status = 'cancelled' THEN
    FOR v_item IN
      SELECT item.variant_id, item.quantity
      FROM public.order_items AS item
      WHERE item.order_id = v_order.id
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
        variant_id, order_id, reserved_delta, reason, changed_by
      )
      VALUES (
        v_item.variant_id, v_order.id, -v_item.quantity,
        'order_cancelled', CASE WHEN auth.role() = 'service_role' THEN NULL ELSE auth.uid() END
      );
    END LOOP;
  END IF;

  IF v_target_order_status IS NOT NULL THEN
    UPDATE public.orders
    SET status = v_target_order_status,
        shipment_status = v_target_shipment_status,
        payment_status = CASE
          WHEN v_state = 45 AND payment_method = 'cod'
            THEN 'paid'::public.payment_status
          ELSE payment_status
        END
    WHERE id = v_order.id;

    INSERT INTO public.order_status_history (
      order_id, from_status, to_status, reason, changed_by
    )
    VALUES (
      v_order.id,
      v_order.status,
      v_target_order_status,
      'Bosta state ' || p_state_code,
      CASE WHEN auth.role() = 'service_role' THEN NULL ELSE auth.uid() END
    );

    INSERT INTO public.audit_logs (
      actor_user_id, action, target_type, target_id, metadata
    )
    VALUES (
      CASE WHEN auth.role() = 'service_role' THEN NULL ELSE auth.uid() END,
      'bosta_order_status_synced',
      'order',
      v_order.id::text,
      jsonb_build_object('from_status', v_order.status, 'to_status', v_target_order_status)
    );
  ELSE
    UPDATE public.orders
    SET shipment_status = v_target_shipment_status
    WHERE id = v_order.id
      AND shipment_status IS DISTINCT FROM v_target_shipment_status;
  END IF;

  RETURN QUERY
  SELECT false, v_order.id, v_order.locale,
         COALESCE(v_target_order_status, v_order.status),
         v_target_shipment_status;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_bosta_shipment_event(
  text, text, text, text, text, text, text, bigint, text, text, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_bosta_shipment_event(
  text, text, text, text, text, text, text, bigint, text, text, jsonb
) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_customer_order_timeline(
  p_order_number text
)
RETURNS TABLE (
  carrier_code text,
  tracking_number text,
  shipment_status public.shipment_status,
  state_code text,
  last_synced_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  status_timeline jsonb,
  events jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    shipments.carrier_code,
    shipments.tracking_number,
    shipments.status,
    shipments.state_code,
    shipments.last_synced_at,
    shipments.shipped_at,
    shipments.delivered_at,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'from_status', recent.from_status,
          'to_status', recent.to_status,
          'created_at', recent.created_at
        )
        ORDER BY recent.created_at
      )
      FROM (
        SELECT history.from_status, history.to_status, history.created_at
        FROM public.order_status_history AS history
        WHERE history.order_id = orders.id
        ORDER BY history.created_at DESC
        LIMIT 50
      ) AS recent
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'state_code', recent.state_code,
          'event_type', recent.event_type,
          'created_at', recent.created_at
        )
        ORDER BY recent.created_at
      )
      FROM (
        SELECT event.state_code, event.event_type, event.created_at
        FROM public.shipment_events AS event
        WHERE event.order_id = orders.id
        ORDER BY event.created_at DESC
        LIMIT 50
      ) AS recent
    ), '[]'::jsonb)
  FROM public.orders AS orders
  LEFT JOIN public.shipments AS shipments ON shipments.order_id = orders.id
  WHERE auth.uid() IS NOT NULL
    AND orders.customer_user_id = auth.uid()
    AND orders.order_number = upper(btrim(COALESCE(p_order_number, '')))
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_customer_order_timeline(text)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_customer_order_timeline(text)
TO authenticated;

COMMIT;
