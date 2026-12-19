BEGIN;

ALTER TABLE public.orders
  ADD COLUMN customer_user_id uuid
  REFERENCES auth.users (id) ON DELETE SET NULL;

CREATE INDEX orders_customer_user_created_idx
  ON public.orders (customer_user_id, created_at DESC)
  WHERE customer_user_id IS NOT NULL;

CREATE POLICY orders_customer_read_self
ON public.orders
FOR SELECT TO authenticated
USING (customer_user_id = (SELECT auth.uid()));

CREATE POLICY order_items_customer_read_self
ON public.order_items
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.orders AS orders
    WHERE orders.id = order_items.order_id
      AND orders.customer_user_id = (SELECT auth.uid())
  )
);

CREATE FUNCTION public.create_customer_order(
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
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
    OR p_customer_user_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated customer order is not permitted';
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

COMMIT;
