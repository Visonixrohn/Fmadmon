create sequence if not exists public.cotizacion_numero_seq;

create or replace function public.siguiente_numero_cotizacion()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'COT-' || to_char(current_date, 'YYYY') || '-' ||
    lpad(nextval('public.cotizacion_numero_seq'::regclass)::text, 6, '0');
$$;

revoke all on function public.siguiente_numero_cotizacion() from public;
grant execute on function public.siguiente_numero_cotizacion() to authenticated;

notify pgrst, 'reload schema';
