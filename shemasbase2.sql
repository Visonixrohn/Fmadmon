-- Inventario de activos fijos y control de consignaciones.
-- Ejecutar en Supabase despues de esquemabase.sql.

begin;

do $$
begin
  alter table public.consignment_assets
    drop constraint if exists consignment_assets_status_check;
  alter table public.consignment_assets
    add constraint consignment_assets_status_check
    check (status in ('available', 'delivered', 'damaged', 'lost', 'repaired', 'donated'));
end;
$$;

alter table public.consignment_assets
  add column if not exists acquisition_date date not null default current_date,
  add column if not exists serial_number text,
  add column if not exists brand text,
  add column if not exists model text,
  add column if not exists physical_condition text not null default 'good',
  add column if not exists useful_life_months integer,
  add column if not exists residual_value numeric(14, 2) not null default 0,
  add column if not exists location text;

alter table public.consignment_asset_movements
  add column if not exists owner_id uuid references auth.users(id) on delete cascade default auth.uid(),
  add column if not exists from_establishment_id uuid references public.establishments(id) on delete set null,
  add column if not exists to_establishment_id uuid references public.establishments(id) on delete set null;

create table if not exists public.fixed_asset_inventory_takes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  take_date date not null default current_date,
  notes text,
  total_assets integer not null default 0 check (total_assets >= 0),
  found_assets integer not null default 0 check (found_assets >= 0),
  missing_assets integer not null default 0 check (missing_assets >= 0),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.fixed_asset_inventory_take_items (
  id uuid primary key default gen_random_uuid(),
  take_id uuid not null references public.fixed_asset_inventory_takes(id) on delete cascade,
  asset_id uuid not null references public.consignment_assets(id) on delete restrict,
  asset_code text not null,
  asset_name text not null,
  book_value numeric(14, 2) not null check (book_value >= 0),
  expected_establishment_id uuid references public.establishments(id) on delete set null,
  counted_establishment_id uuid references public.establishments(id) on delete set null,
  found boolean not null default true,
  physical_condition text,
  observations text,
  created_at timestamptz not null default now(),
  unique (take_id, asset_id)
);

create table if not exists public.fixed_asset_incidents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset_id uuid not null references public.consignment_assets(id) on delete restrict,
  incident_type text not null check (incident_type in ('damaged', 'lost', 'gifted')),
  incident_date date not null default current_date,
  value_at_incident numeric(14, 2) not null check (value_at_incident >= 0),
  establishment_id uuid references public.establishments(id) on delete set null,
  recipient_name text,
  description text,
  observations text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists fixed_asset_inventory_takes_date_idx
  on public.fixed_asset_inventory_takes(take_date desc);
create index if not exists fixed_asset_inventory_take_items_take_idx
  on public.fixed_asset_inventory_take_items(take_id);
create index if not exists fixed_asset_incidents_asset_date_idx
  on public.fixed_asset_incidents(asset_id, incident_date desc);
create index if not exists consignment_assets_establishment_status_idx
  on public.consignment_assets(establishment_id, status);
create index if not exists consignment_asset_movements_asset_date_idx
  on public.consignment_asset_movements(asset_id, movement_date desc);

alter table public.fixed_asset_inventory_takes enable row level security;
alter table public.fixed_asset_inventory_take_items enable row level security;
alter table public.fixed_asset_incidents enable row level security;

drop policy if exists "Authenticated users manage fixed asset inventory takes"
  on public.fixed_asset_inventory_takes;
create policy "Authenticated users manage fixed asset inventory takes"
  on public.fixed_asset_inventory_takes for all to authenticated
  using (true) with check (true);

drop policy if exists "Authenticated users manage fixed asset inventory take items"
  on public.fixed_asset_inventory_take_items;
create policy "Authenticated users manage fixed asset inventory take items"
  on public.fixed_asset_inventory_take_items for all to authenticated
  using (true) with check (true);

drop policy if exists "Authenticated users manage fixed asset incidents"
  on public.fixed_asset_incidents;
create policy "Authenticated users manage fixed asset incidents"
  on public.fixed_asset_incidents for all to authenticated
  using (true) with check (true);

grant select, insert, update, delete on
  public.consignment_assets, public.consignment_asset_movements,
  public.fixed_asset_inventory_takes, public.fixed_asset_inventory_take_items,
  public.fixed_asset_incidents to authenticated;

create or replace function public.assign_fixed_asset(
  p_asset_id uuid,
  p_establishment_id uuid,
  p_responsible_name text default null,
  p_observations text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_asset public.consignment_assets%rowtype;
begin
  if v_owner is null then raise exception 'Debes iniciar sesion.'; end if;

  select * into v_asset
  from public.consignment_assets
  where id = p_asset_id
  for update;
  if not found then raise exception 'No se encontro el activo.'; end if;

  if p_establishment_id is not null and not exists (
    select 1 from public.establishments where id = p_establishment_id
  ) then
    raise exception 'No se encontro el establecimiento.'; end if;

  if v_asset.status in ('lost', 'donated') then
    raise exception 'No se puede asignar un activo perdido o donado.'; end if;

  update public.consignment_assets
  set establishment_id = p_establishment_id,
      status = case
        when p_establishment_id is null then 'available'
        when status = 'damaged' then 'damaged'
        else 'delivered'
      end,
      responsible_name = coalesce(nullif(btrim(p_responsible_name), ''), responsible_name),
      updated_at = now()
  where id = p_asset_id;

  insert into public.consignment_asset_movements (
    owner_id, asset_id, establishment_id, from_establishment_id,
    to_establishment_id, movement_type, movement_date, responsible_name,
    observations, created_by
  ) values (
    v_asset.owner_id, p_asset_id, p_establishment_id, v_asset.establishment_id,
    p_establishment_id,
    case when p_establishment_id is null then 'returned' else 'assigned' end,
    current_date, p_responsible_name, p_observations, v_owner
  );

  return p_asset_id;
end;
$$;

create or replace function public.record_fixed_asset_incident(
  p_asset_id uuid,
  p_incident_type text,
  p_incident_date date default current_date,
  p_description text default null,
  p_recipient_name text default null,
  p_observations text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_asset public.consignment_assets%rowtype;
  v_incident_id uuid;
  v_status text;
begin
  if v_owner is null then raise exception 'Debes iniciar sesion.'; end if;
  if p_incident_type not in ('damaged', 'lost', 'gifted') then
    raise exception 'Tipo de incidencia no valido.';
  end if;

  select * into v_asset
  from public.consignment_assets
  where id = p_asset_id
  for update;
  if not found then raise exception 'No se encontro el activo.'; end if;
  if v_asset.status in ('lost', 'donated') then
    raise exception 'El activo ya fue dado de baja.'; end if;

  v_status := case p_incident_type
    when 'damaged' then 'damaged'
    when 'lost' then 'lost'
    else 'donated'
  end;

  insert into public.fixed_asset_incidents (
    owner_id, asset_id, incident_type, incident_date, value_at_incident,
    establishment_id, recipient_name, description, observations, created_by
  ) values (
    v_asset.owner_id, p_asset_id, p_incident_type, p_incident_date,
    v_asset.acquisition_value, v_asset.establishment_id,
    nullif(btrim(p_recipient_name), ''), p_description, p_observations, v_owner
  ) returning id into v_incident_id;

  update public.consignment_assets
  set status = v_status,
      physical_condition = case when p_incident_type = 'damaged' then 'damaged' else physical_condition end,
      updated_at = now()
  where id = p_asset_id;

  insert into public.consignment_asset_movements (
    owner_id, asset_id, establishment_id, from_establishment_id,
    to_establishment_id, movement_type, movement_date, responsible_name,
    observations, created_by
  ) values (
    v_asset.owner_id, p_asset_id, v_asset.establishment_id,
    v_asset.establishment_id, v_asset.establishment_id,
    'incident_' || p_incident_type, p_incident_date, v_asset.responsible_name,
    concat_ws(' · ', nullif(btrim(p_description), ''), nullif(btrim(p_observations), '')),
    v_owner
  );

  return v_incident_id;
end;
$$;

create or replace function public.record_fixed_asset_inventory_take(
  p_notes text,
  p_items jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_take_id uuid;
  v_item jsonb;
  v_asset public.consignment_assets%rowtype;
  v_total integer := 0;
  v_found integer := 0;
begin
  if v_owner is null then raise exception 'Debes iniciar sesion.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Incluye al menos un activo en la toma de inventario.';
  end if;

  insert into public.fixed_asset_inventory_takes (owner_id, notes, created_by)
  values (v_owner, p_notes, v_owner)
  returning id into v_take_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    select * into v_asset
    from public.consignment_assets
    where id = (v_item->>'asset_id')::uuid;
    if not found then raise exception 'Uno de los activos no existe.'; end if;

    insert into public.fixed_asset_inventory_take_items (
      take_id, asset_id, asset_code, asset_name, book_value,
      expected_establishment_id, counted_establishment_id, found,
      physical_condition, observations
    ) values (
      v_take_id, v_asset.id, v_asset.code, v_asset.name, v_asset.acquisition_value,
      v_asset.establishment_id,
      nullif(v_item->>'counted_establishment_id', '')::uuid,
      coalesce((v_item->>'found')::boolean, false),
      nullif(v_item->>'physical_condition', ''),
      nullif(v_item->>'observations', '')
    );

    v_total := v_total + 1;
    if coalesce((v_item->>'found')::boolean, false) then
      v_found := v_found + 1;
    end if;
  end loop;

  update public.fixed_asset_inventory_takes
  set total_assets = v_total, found_assets = v_found, missing_assets = v_total - v_found
  where id = v_take_id;

  return v_take_id;
end;
$$;

revoke all on function public.assign_fixed_asset(uuid, uuid, text, text) from public;
revoke all on function public.record_fixed_asset_incident(uuid, text, date, text, text, text) from public;
revoke all on function public.record_fixed_asset_inventory_take(text, jsonb) from public;
grant execute on function public.assign_fixed_asset(uuid, uuid, text, text) to authenticated;
grant execute on function public.record_fixed_asset_incident(uuid, text, date, text, text, text) to authenticated;
grant execute on function public.record_fixed_asset_inventory_take(text, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
