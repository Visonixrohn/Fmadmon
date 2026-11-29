alter table public.sales
  add column if not exists fiscal_invoice_id uuid references public.facturas(id) on delete set null,
  add column if not exists fiscal_details jsonb not null default '{}'::jsonb;

create or replace function public.issue_sales_order_sar(p_sale_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales%rowtype;
  v_issued_sale public.sales%rowtype;
  v_invoice jsonb;
  v_details jsonb;
  v_tax_types jsonb;
  v_fiscal_details jsonb;
  v_customer_rtn text;
  v_fiscal_config public.datos_facturacion%rowtype;
  v_invoice_row public.facturas%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para emitir facturas.';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and owner_id = auth.uid()
  for update;
  if not found or v_sale.status <> 'draft' then
    raise exception 'No se encontró una factura en borrador para emitir.';
  end if;
  if v_sale.fiscal_invoice_id is not null then
    raise exception 'Este comprobante ya tiene una factura fiscal asociada.';
  end if;
  if not exists (select 1 from public.sale_items where sale_id = p_sale_id) then
    raise exception 'El comprobante no tiene productos.';
  end if;
  select * into v_fiscal_config
  from public.datos_facturacion
  order by updated_at desc nulls last
  limit 1
  for update;
  if not found then
    raise exception 'Configure los datos fiscales del SAR antes de emitir facturas.';
  end if;

  v_fiscal_details := coalesce(v_sale.fiscal_details, '{}'::jsonb);
  if jsonb_typeof(v_fiscal_details) <> 'object' then
    raise exception 'Los datos fiscales de la factura no son válidos.';
  end if;
  v_tax_types := coalesce(v_fiscal_details->'tax_types', '{}'::jsonb);
  if jsonb_typeof(v_tax_types) <> 'object' then
    raise exception 'La clasificación de impuestos no es válida.';
  end if;
  v_customer_rtn := nullif(regexp_replace(coalesce(v_sale.customer_rtn, ''), '[^0-9]', '', 'g'), '');
  if v_customer_rtn is not null and length(v_customer_rtn) <> 14 then
    raise exception 'El RTN del cliente debe contener 14 dígitos.';
  end if;

  select coalesce(jsonb_agg(line_data.details order by line_data.line_number), '[]'::jsonb)
  into v_details
  from (
    select row_number() over (order by item.created_at, item.id) as line_number,
      jsonb_build_object(
        'linea', row_number() over (order by item.created_at, item.id),
        'descripcion', item.recipe_name,
        'cantidad', item.quantity,
        'precio_unitario', item.unit_price,
        'descuento', 0,
        'tipo_gravamen', 'tasa_cero'
      ) as details
    from public.sale_items item
    where item.sale_id = p_sale_id
  ) line_data;

  if exists (
    select 1
    from public.sale_items item
    where item.sale_id = p_sale_id
      and coalesce(v_tax_types->>item.recipe_id::text, 'gravado_15')
        not in ('gravado_15', 'gravado_18', 'exento', 'exonerado', 'tasa_cero')
  ) then
    raise exception 'Una línea contiene una clasificación de gravamen no válida.';
  end if;
  if exists (
    select 1
    from public.sale_items item
    where item.sale_id = p_sale_id
      and coalesce(v_tax_types->>item.recipe_id::text, 'gravado_15') = 'exonerado'
  ) and (
    nullif(btrim(v_fiscal_details->>'no_orden_exenta'), '') is null
    or nullif(btrim(v_fiscal_details->>'no_constancia_exonerado'), '') is null
  ) then
    raise exception 'Para líneas exoneradas ingresa el número de orden exenta y la constancia de exoneración.';
  end if;

  v_invoice := public.emitir_factura(
    jsonb_build_object(
      'cliente_nombre', v_sale.customer_name,
      'cliente_rtn', v_customer_rtn,
      'cliente_direccion', v_sale.customer_address,
      'cliente_email', v_sale.customer_email,
      'no_orden_exenta', v_fiscal_details->>'no_orden_exenta',
      'no_constancia_exonerado', v_fiscal_details->>'no_constancia_exonerado',
      'no_registro_sag', v_fiscal_details->>'no_registro_sag',
      'estado', 'emitida'
    ),
    v_details
  );

  with line_data as (
    select
      row_number() over (order by item.created_at, item.id) as line_number,
      coalesce(v_tax_types->>item.recipe_id::text, 'gravado_15') as tipo_gravamen
    from public.sale_items item
    where item.sale_id = p_sale_id
  ),
  invoice_lines as (
    select
      detail.id,
      line_data.tipo_gravamen,
      round(detail.cantidad * detail.precio_unitario - detail.descuento, 2) as gross_amount,
      case line_data.tipo_gravamen
        when 'gravado_15' then coalesce(v_fiscal_config.tasa_isv_15, 15)
        when 'gravado_18' then coalesce(v_fiscal_config.tasa_isv_18, 18)
        else 0
      end as tax_rate
    from public.detalle_facturas detail
    join line_data on line_data.line_number = detail.linea
    where detail.factura_id = (v_invoice->>'id')::uuid
  )
  update public.detalle_facturas detail
  set tipo_gravamen = invoice_lines.tipo_gravamen,
      subtotal_linea = invoice_lines.gross_amount
        - round(invoice_lines.gross_amount * invoice_lines.tax_rate / (100 + invoice_lines.tax_rate), 2),
      isv_linea = round(invoice_lines.gross_amount * invoice_lines.tax_rate / (100 + invoice_lines.tax_rate), 2),
      total_linea = invoice_lines.gross_amount
  from invoice_lines
  where detail.id = invoice_lines.id;

  update public.facturas invoice
  set subtotal = totals.subtotal,
      descuento_total = totals.descuento_total,
      valores_exentos = totals.valores_exentos,
      valores_exonerados = totals.valores_exonerados,
      valores_tasa_cero = totals.valores_tasa_cero,
      monto_gravable_15 = totals.monto_gravable_15,
      isv_15 = totals.isv_15,
      monto_gravable_18 = totals.monto_gravable_18,
      isv_18 = totals.isv_18,
      total = totals.subtotal + totals.isv_15 + totals.isv_18,
      fiscal_snapshot = jsonb_set(invoice.fiscal_snapshot, '{precios_incluyen_isv}', 'true'::jsonb, true)
  from (
    select
      coalesce(sum(subtotal_linea), 0) as subtotal,
      coalesce(sum(descuento), 0) as descuento_total,
      coalesce(sum(subtotal_linea) filter (where tipo_gravamen = 'exento'), 0) as valores_exentos,
      coalesce(sum(subtotal_linea) filter (where tipo_gravamen = 'exonerado'), 0) as valores_exonerados,
      coalesce(sum(subtotal_linea) filter (where tipo_gravamen = 'tasa_cero'), 0) as valores_tasa_cero,
      coalesce(sum(subtotal_linea) filter (where tipo_gravamen = 'gravado_15'), 0) as monto_gravable_15,
      coalesce(sum(isv_linea) filter (where tipo_gravamen = 'gravado_15'), 0) as isv_15,
      coalesce(sum(subtotal_linea) filter (where tipo_gravamen = 'gravado_18'), 0) as monto_gravable_18,
      coalesce(sum(isv_linea) filter (where tipo_gravamen = 'gravado_18'), 0) as isv_18
    from public.detalle_facturas
    where factura_id = (v_invoice->>'id')::uuid
  ) totals
  where invoice.id = (v_invoice->>'id')::uuid
  returning * into v_invoice_row;

  v_invoice := to_jsonb(v_invoice_row);
  perform public.issue_sales_order(p_sale_id);
  update public.sales
  set fiscal_invoice_id = (v_invoice->>'id')::uuid,
      invoice_number = v_invoice->>'numero_factura',
      invoice_date = (v_invoice->>'fecha_emision')::date,
      subtotal = (v_invoice->>'subtotal')::numeric,
      total = (v_invoice->>'total')::numeric
  where id = p_sale_id
  returning * into v_issued_sale;

  return jsonb_build_object('sale', to_jsonb(v_issued_sale), 'factura', v_invoice);
end;
$$;

create or replace function public.complete_manual_reservation_sar(
  p_reservation_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_payment_method text,
  p_payment_status text,
  p_price_type text,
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
  v_reservation public.manual_reservations%rowtype;
  v_recipe_count integer;
  v_sale_id uuid;
  v_issue_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para facturar una reservación.';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'transfer', 'card', 'other')
     or p_payment_status is null or p_payment_status not in ('paid', 'pending')
     or p_price_type is null or p_price_type not in ('detail', 'wholesale', 'event') then
    raise exception 'Selecciona opciones válidas de pago y precio.';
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

  select * into v_reservation
  from public.manual_reservations
  where id = p_reservation_id and owner_id = auth.uid() and status = 'active'
  for update;
  if not found then
    raise exception 'La reservación ya fue completada, cancelada o no existe.';
  end if;

  select count(distinct b.recipe_id) into v_recipe_count
  from jsonb_to_recordset(v_reservation.batch_allocations)
    as allocation(batch_id uuid, quantity integer)
  join public.batches b on b.id = allocation.batch_id
  where allocation.quantity > 0;
  if v_recipe_count <> 1 then
    raise exception 'No se encontró una receta compatible para el producto reservado.';
  end if;

  update public.manual_reservations set status = 'completed' where id = v_reservation.id;
  v_sale_id := public.save_web_products_sales_order(
    p_customer_name,
    p_customer_phone,
    p_payment_method,
    p_payment_status,
    jsonb_build_array(jsonb_build_object(
      'web_product_id', v_reservation.web_product_id,
      'quantity', v_reservation.quantity,
      'price_type', p_price_type
    ))
  );
  update public.sales
  set customer_rtn = nullif(regexp_replace(coalesce(p_customer_rtn, ''), '[^0-9]', '', 'g'), ''),
      customer_address = nullif(btrim(p_customer_address), ''),
      customer_email = nullif(btrim(p_customer_email), ''),
      notes = nullif(btrim(p_fiscal_details->>'notes'), ''),
      conditions = nullif(btrim(p_fiscal_details->>'conditions'), ''),
      financial_account_id = p_financial_account_id,
      fiscal_details = coalesce(p_fiscal_details, '{}'::jsonb)
  where id = v_sale_id;

  v_issue_result := public.issue_sales_order_sar(v_sale_id);
  return jsonb_build_object(
    'sale_id', v_sale_id,
    'sale', v_issue_result->'sale',
    'factura', v_issue_result->'factura'
  );
end;
$$;

revoke all on function public.issue_sales_order_sar(uuid) from public;
revoke all on function public.complete_manual_reservation_sar(uuid, text, text, text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.issue_sales_order_sar(uuid) to authenticated;
grant execute on function public.complete_manual_reservation_sar(uuid, text, text, text, text, text, text, text, text, jsonb, text) to authenticated;

notify pgrst, 'reload schema';
