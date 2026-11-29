alter table public.sales
  drop constraint if exists sales_status_check,
  drop constraint if exists sales_check;

alter table public.sales
  add constraint sales_status_check
    check (status in ('draft', 'issued', 'cancelled')),
  add constraint sales_check
    check (
      (status in ('draft', 'cancelled') and invoice_number is null and invoice_date is null and issued_at is null)
      or (status in ('issued', 'cancelled') and invoice_number is not null and invoice_date is not null and issued_at is not null)
    ),
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
  add column if not exists cancellation_reason text;

create or replace function public.cancel_pending_sales_order(
  p_sale_id uuid,
  p_access_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_sale public.sales%rowtype;
begin
  if v_owner is null then
    raise exception 'Debes iniciar sesión para eliminar comprobantes.';
  end if;
  if p_access_code is distinct from '8863' then
    raise exception 'La clave de acceso no es válida.';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and owner_id = v_owner
  for update;
  if not found then
    raise exception 'No se encontró el comprobante.';
  end if;
  if v_sale.status not in ('draft', 'issued') or v_sale.payment_status <> 'pending' then
    raise exception 'Solo se pueden eliminar comprobantes activos con pago pendiente.';
  end if;

  perform recipe.id
  from public.recipes recipe
  join public.sale_items item on item.recipe_id = recipe.id
  where item.sale_id = v_sale.id
  order by recipe.id
  for update of recipe;

  update public.sales
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = v_owner,
      cancellation_reason = 'Baja interna autorizada de comprobante con pago pendiente.'
  where id = v_sale.id;

  return jsonb_build_object(
    'sale_id', v_sale.id,
    'invoice_number', v_sale.invoice_number,
    'fiscal_invoice_preserved', v_sale.fiscal_invoice_id is not null
  );
end;
$$;

revoke all on function public.cancel_pending_sales_order(uuid, text) from public;
grant execute on function public.cancel_pending_sales_order(uuid, text) to authenticated;

notify pgrst, 'reload schema';
