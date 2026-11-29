create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  rtn text,
  phone text,
  location text,
  website text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.suppliers enable row level security;

drop policy if exists "Authenticated users manage shared suppliers" on public.suppliers;
create policy "Authenticated users manage shared suppliers" on public.suppliers
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.suppliers to authenticated;

alter table public.purchases
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

create index if not exists suppliers_name_idx on public.suppliers(name);
create index if not exists purchases_supplier_id_idx on public.purchases(supplier_id);

insert into public.suppliers (owner_id, name)
select distinct on (p.owner_id, lower(btrim(p.supplier_name)))
  p.owner_id, btrim(p.supplier_name)
from public.purchases p
where nullif(btrim(p.supplier_name), '') is not null
  and lower(btrim(p.supplier_name)) <> 'proveedor general'
  and not exists (
    select 1
    from public.suppliers s
    where s.owner_id = p.owner_id
      and lower(btrim(s.name)) = lower(btrim(p.supplier_name))
  )
order by p.owner_id, lower(btrim(p.supplier_name)), btrim(p.supplier_name);

update public.purchases p
set supplier_id = s.id
from public.suppliers s
where p.supplier_id is null
  and p.owner_id = s.owner_id
  and lower(btrim(p.supplier_name)) = lower(btrim(s.name));

-- Only change the customer-name default; existing payment method and status data remain untouched.
alter table public.sales
  alter column customer_name set default 'Consumidor Final';
