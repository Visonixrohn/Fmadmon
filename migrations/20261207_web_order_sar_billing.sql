create or replace function public.complete_web_order_sar(
  p_order_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_payment_method text,
  p_payment_status text,
  p_customer_rtn text,
  p_customer_address text,
  p_customer_email text,
  p_fiscal_details jsonb,
  p_financial_account_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.web_orders%rowtype;
  v_item record;
  v_sale_id uuid;
  v_items jsonb;
  v_issue_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para facturar pedidos web.';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'transfer', 'card', 'other')
     or p_payment_status is null or p_payment_status not in ('paid', 'pending') then
    raise exception 'Selecciona opciones válidas de pago.';
  end if;
  if p_payment_method in ('transfer', 'card') and (
    p_financial_account_id is null or not exists (
      select 1 from public.financial_accounts
      where code = p_financial_account_id and active
    )
  ) then
    raise exception 'Selecciona una cuenta bancaria activa para este pago.';
  end if;
  if nullif(trim(p_customer_name), '') is null or length(trim(p_customer_name)) > 160
     or (p_customer_phone is not null and length(trim(p_customer_phone)) > 40)
     or (p_customer_email is not null and length(trim(p_customer_email)) > 254)
     or (p_customer_address is not null and length(trim(p_customer_address)) > 500)
     or (p_fiscal_details is not null and jsonb_typeof(p_fiscal_details) <> 'object') then
    raise exception 'Los datos del cliente o de la factura no son válidos.';
  end if;

  select * into v_order
  from public.web_orders
  where id = p_order_id and status = 'confirmed'
  for update;
  if not found then
    raise exception 'El pedido debe estar reservado y no haber sido facturado o cancelado.';
  end if;

  for v_item in
    select distinct recipe_id from public.web_order_items
    where web_order_id = p_order_id order by recipe_id
  loop
    perform 1 from public.recipes where id = v_item.recipe_id for update;
  end loop;

  select jsonb_agg(jsonb_build_object(
    'recipe_id', recipe_id,
    'quantity', quantity,
    'price_type', 'detail'
  ))
  into v_items
  from (
    select recipe_id, sum(quantity)::integer as quantity
    from public.web_order_items
    where web_order_id = p_order_id
    group by recipe_id
  ) order_items;

  update public.web_orders set status = 'completed', updated_at = now() where id = p_order_id;
  v_sale_id := public.save_sales_order(
    null, p_customer_name, p_customer_phone,
    p_payment_method, p_payment_status, v_items
  );

  update public.sale_items si
  set unit_price = order_prices.unit_price,
      line_total = round(order_prices.unit_price * si.quantity, 2)
  from (
    select recipe_id, sum(quantity)::integer as quantity,
      sum(unit_price * quantity) / nullif(sum(quantity), 0) as unit_price
    from public.web_order_items
    where web_order_id = p_order_id
    group by recipe_id
  ) order_prices
  where si.sale_id = v_sale_id and si.recipe_id = order_prices.recipe_id;

  update public.sales s
  set customer_rtn = nullif(regexp_replace(coalesce(p_customer_rtn, ''), '[^0-9]', '', 'g'), ''),
      customer_address = nullif(btrim(p_customer_address), ''),
      customer_email = nullif(btrim(p_customer_email), ''),
      notes = nullif(btrim(p_fiscal_details->>'notes'), ''),
      conditions = nullif(btrim(p_fiscal_details->>'conditions'), ''),
      financial_account_id = p_financial_account_id,
      fiscal_details = coalesce(p_fiscal_details, '{}'::jsonb),
      subtotal = totals.total,
      total = totals.total
  from (
    select coalesce(sum(line_total), 0) as total
    from public.sale_items
    where sale_id = v_sale_id
  ) totals
  where s.id = v_sale_id;

  v_issue_result := public.issue_sales_order_sar(v_sale_id);
  update public.web_orders set sale_id = v_sale_id where id = p_order_id;

  return jsonb_build_object(
    'sale_id', v_sale_id,
    'sale', v_issue_result->'sale',
    'factura', v_issue_result->'factura'
  );
end;
$$;

revoke all on function public.complete_web_order_sar(uuid, text, text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.complete_web_order_sar(uuid, text, text, text, text, text, text, text, jsonb, text) to authenticated;

notify pgrst, 'reload schema';