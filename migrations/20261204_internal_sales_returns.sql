create table if not exists public.sales_returns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete restrict,
  return_date date not null default current_date,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  amount numeric(14, 2) not null check (amount >= 0),
  payment_method text not null check (payment_method in ('cash', 'transfer', 'card', 'other')),
  financial_account_id text not null references public.financial_accounts(code) on delete restrict,
  financial_account_movement_id uuid unique
    references public.financial_account_movements(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.sales_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.sales_returns(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  line_total numeric(14, 2) not null check (line_total >= 0),
  unit_cost numeric(14, 4) not null default 0 check (unit_cost >= 0),
  restocked boolean not null default true,
  batch_id uuid references public.batches(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists sales_returns_sale_idx
  on public.sales_returns(sale_id, return_date desc);
create index if not exists sales_return_items_sale_item_idx
  on public.sales_return_items(sale_item_id);

alter table public.sales_returns enable row level security;
alter table public.sales_return_items enable row level security;

drop policy if exists "Owners read their sales returns" on public.sales_returns;
create policy "Owners read their sales returns" on public.sales_returns
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "Owners read their sales return items" on public.sales_return_items;
create policy "Owners read their sales return items" on public.sales_return_items
  for select to authenticated using (
    exists (
      select 1
      from public.sales_returns r
      where r.id = return_id and r.owner_id = auth.uid()
    )
  );

grant select on public.sales_returns, public.sales_return_items to authenticated;

create or replace function public.return_sales_invoice_internal(
  p_sale_id uuid,
  p_items jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_sale_item public.sale_items%rowtype;
  v_request record;
  v_return_id uuid;
  v_movement_id uuid;
  v_batch_id uuid;
  v_account_id text;
  v_returned_quantity bigint;
  v_fiscal_line_total numeric(14, 2);
  v_fiscal_line_quantity numeric(14, 3);
  v_refund_line_total numeric(14, 2);
  v_prices_include_isv boolean := false;
  v_amount numeric(14, 2) := 0;
begin
  if v_owner is null then
    raise exception 'Debes iniciar sesión para registrar devoluciones.';
  end if;
  if nullif(btrim(p_reason), '') is null or length(btrim(p_reason)) > 500 then
    raise exception 'Ingresa un motivo de devolución de hasta 500 caracteres.';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'Selecciona al menos un producto y revisa las cantidades devueltas.';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(sale_item_id uuid, quantity integer, restocked boolean)
    where item.sale_item_id is null or item.quantity is null or item.quantity <= 0 or item.restocked is null
  ) or exists (
    select sale_item_id
    from jsonb_to_recordset(p_items) as item(sale_item_id uuid, quantity integer, restocked boolean)
    group by sale_item_id
    having count(*) > 1
  ) then
    raise exception 'La devolución contiene líneas duplicadas o cantidades inválidas.';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and owner_id = v_owner and status = 'issued'
  for update;
  if not found then
    raise exception 'No se encontró una factura emitida que puedas devolver.';
  end if;
  if v_sale.payment_status <> 'paid' then
    raise exception 'Registra primero el pago de la factura antes de reembolsarla.';
  end if;
  if v_sale.fiscal_invoice_id is not null then
    select coalesce((fiscal_snapshot->>'precios_incluyen_isv')::boolean, false)
    into v_prices_include_isv
    from public.facturas
    where id = v_sale.fiscal_invoice_id;
  end if;

  v_account_id := coalesce(
    v_sale.financial_account_id,
    case when v_sale.payment_method = 'cash' then 'cash' else 'unassigned-bank' end
  );
  perform 1
  from public.financial_accounts
  where code = v_account_id and active
  for update;
  if not found then
    raise exception 'La cuenta original del pago está inactiva o no existe.';
  end if;

  for v_request in
    select *
    from jsonb_to_recordset(p_items) as item(sale_item_id uuid, quantity integer, restocked boolean)
    order by sale_item_id
  loop
    select * into v_sale_item
    from public.sale_items
    where id = v_request.sale_item_id and sale_id = p_sale_id
    for update;
    if not found then
      raise exception 'Una línea seleccionada no pertenece a esta factura.';
    end if;

    select coalesce(sum(return_item.quantity), 0)
    into v_returned_quantity
    from public.sales_return_items return_item
    join public.sales_returns sale_return on sale_return.id = return_item.return_id
    where return_item.sale_item_id = v_sale_item.id;
    if v_returned_quantity + v_request.quantity > v_sale_item.quantity then
      raise exception 'La cantidad devuelta de "%" supera las unidades facturadas disponibles.',
        v_sale_item.recipe_name;
    end if;

    v_refund_line_total := round(v_sale_item.unit_price * v_request.quantity, 2);
    if v_sale.fiscal_invoice_id is not null and not v_prices_include_isv then
      select detail.total_linea, detail.cantidad
      into v_fiscal_line_total, v_fiscal_line_quantity
      from public.detalle_facturas detail
      join (
        select id, row_number() over (order by created_at, id) as line_number
        from public.sale_items
        where sale_id = p_sale_id
      ) sale_line on sale_line.line_number = detail.linea
      where sale_line.id = v_sale_item.id
        and detail.factura_id = v_sale.fiscal_invoice_id;
      if found and v_fiscal_line_quantity > 0 then
        v_refund_line_total := round(v_fiscal_line_total * v_request.quantity / v_fiscal_line_quantity, 2);
      end if;
    end if;
    v_amount := v_amount + v_refund_line_total;
  end loop;

  insert into public.sales_returns (
    owner_id, sale_id, reason, amount, payment_method, financial_account_id
  )
  values (
    v_owner, p_sale_id, btrim(p_reason), round(v_amount, 2),
    v_sale.payment_method, v_account_id
  )
  returning id into v_return_id;

  if v_amount > 0 then
    insert into public.financial_account_movements (
      account_id, movement_date, direction, description, amount
    )
    values (
      v_account_id, current_date, 'outflow',
      'Reembolso devolución de factura ' || coalesce(v_sale.invoice_number, p_sale_id::text),
      round(v_amount, 2)
    )
    returning id into v_movement_id;

    update public.sales_returns
    set financial_account_movement_id = v_movement_id
    where id = v_return_id;
  end if;

  for v_request in
    select *
    from jsonb_to_recordset(p_items) as item(sale_item_id uuid, quantity integer, restocked boolean)
    order by sale_item_id
  loop
    select * into v_sale_item
    from public.sale_items
    where id = v_request.sale_item_id and sale_id = p_sale_id;

    v_refund_line_total := round(v_sale_item.unit_price * v_request.quantity, 2);
    if v_sale.fiscal_invoice_id is not null and not v_prices_include_isv then
      select detail.total_linea, detail.cantidad
      into v_fiscal_line_total, v_fiscal_line_quantity
      from public.detalle_facturas detail
      join (
        select id, row_number() over (order by created_at, id) as line_number
        from public.sale_items
        where sale_id = p_sale_id
      ) sale_line on sale_line.line_number = detail.linea
      where sale_line.id = v_sale_item.id
        and detail.factura_id = v_sale.fiscal_invoice_id;
      if found and v_fiscal_line_quantity > 0 then
        v_refund_line_total := round(v_fiscal_line_total * v_request.quantity / v_fiscal_line_quantity, 2);
      end if;
    end if;

    v_batch_id := null;
    if v_request.restocked then
      select id into v_batch_id
      from public.batches
      where recipe_id = v_sale_item.recipe_id
      order by batch_date desc, created_at desc, id desc
      limit 1
      for update;
      if not found then
        raise exception 'No existe un lote disponible para reingresar "%".',
          v_sale_item.recipe_name;
      end if;

      update public.batches
      set inventory_adjustment = inventory_adjustment + v_request.quantity,
          total_cost = round(total_cost + v_sale_item.unit_cost * v_request.quantity, 2)
      where id = v_batch_id;
    end if;

    insert into public.sales_return_items (
      return_id, sale_item_id, quantity, unit_price, line_total,
      unit_cost, restocked, batch_id
    )
    values (
      v_return_id, v_sale_item.id, v_request.quantity,
      round(v_refund_line_total / v_request.quantity, 2), v_refund_line_total,
      v_sale_item.unit_cost, v_request.restocked, v_batch_id
    );
  end loop;

  return jsonb_build_object(
    'id', v_return_id,
    'sale_id', p_sale_id,
    'invoice_number', v_sale.invoice_number,
    'amount', round(v_amount, 2)
  );
end;
$$;

revoke all on function public.return_sales_invoice_internal(uuid, jsonb, text) from public;
grant execute on function public.return_sales_invoice_internal(uuid, jsonb, text) to authenticated;

notify pgrst, 'reload schema';
