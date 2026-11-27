create table if not exists public.cotizaciones (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  numero_cotizacion text not null unique,
  fecha_emision date not null default current_date,
  fecha_validez date,
  cliente_nombre text not null,
  cliente_rtn text,
  cliente_direccion text,
  cliente_email text,
  cliente_telefono text,
  subtotal numeric(14, 2) not null default 0,
  descuento_total numeric(14, 2) not null default 0,
  valores_exentos numeric(14, 2) not null default 0,
  valores_exonerados numeric(14, 2) not null default 0,
  valores_tasa_cero numeric(14, 2) not null default 0,
  monto_gravable_15 numeric(14, 2) not null default 0,
  isv_15 numeric(14, 2) not null default 0,
  monto_gravable_18 numeric(14, 2) not null default 0,
  isv_18 numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  notas text,
  condiciones text,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'enviada', 'aceptada', 'rechazada', 'vencida', 'cancelada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.detalle_cotizaciones (
  id uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references public.cotizaciones(id) on delete cascade,
  linea integer not null,
  descripcion text not null,
  cantidad numeric(14, 3) not null,
  precio_unitario numeric(14, 2) not null,
  descuento numeric(14, 2) not null default 0,
  tipo_gravamen text not null
    check (tipo_gravamen in ('gravado_15', 'gravado_18', 'exento', 'exonerado', 'tasa_cero')),
  subtotal_linea numeric(14, 2) not null,
  isv_linea numeric(14, 2) not null,
  total_linea numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  unique (cotizacion_id, linea)
);

create index if not exists cotizaciones_created_at_idx
  on public.cotizaciones(created_at desc);
create index if not exists detalle_cotizaciones_cotizacion_idx
  on public.detalle_cotizaciones(cotizacion_id, linea);

alter table public.cotizaciones enable row level security;
alter table public.detalle_cotizaciones enable row level security;

drop policy if exists "Authenticated users manage shared cotizaciones" on public.cotizaciones;
create policy "Authenticated users manage shared cotizaciones" on public.cotizaciones
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users manage shared detalle cotizaciones" on public.detalle_cotizaciones;
create policy "Authenticated users manage shared detalle cotizaciones" on public.detalle_cotizaciones
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete
  on public.cotizaciones, public.detalle_cotizaciones to authenticated;

notify pgrst, 'reload schema';
