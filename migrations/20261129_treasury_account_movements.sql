create table if not exists public.financial_account_movements (
  id uuid primary key default gen_random_uuid(),
  account_id text not null references public.financial_accounts(code) on delete cascade,
  movement_date date not null default current_date,
  direction text not null check (direction in ('inflow', 'outflow')),
  description text not null check (length(btrim(description)) > 0),
  amount numeric(14, 2) not null check (amount > 0),
  created_at timestamptz not null default now()
);

alter table public.financial_account_movements enable row level security;
drop policy if exists "Authenticated users manage financial account movements" on public.financial_account_movements;
create policy "Authenticated users manage financial account movements" on public.financial_account_movements
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.financial_account_movements to authenticated;
revoke delete on public.financial_accounts from authenticated;

create or replace function public.ensure_financial_account_is_active()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_account_code text;
  v_previous_account_code text;
begin
  if tg_table_name = 'financial_account_movements' then
    v_account_code := to_jsonb(new)->>'account_id';
    if tg_op = 'UPDATE' then
      v_previous_account_code := to_jsonb(old)->>'account_id';
    end if;
  else
    v_account_code := to_jsonb(new)->>'financial_account_id';
    if tg_op = 'UPDATE' then
      v_previous_account_code := to_jsonb(old)->>'financial_account_id';
    end if;
  end if;

  if v_account_code is not null and v_account_code is distinct from v_previous_account_code
     and not exists (
       select 1 from public.financial_accounts
       where code = v_account_code and active
     ) then
    raise exception 'La cuenta seleccionada está inhabilitada o no existe.';
  end if;
  return new;
end;
$$;

drop trigger if exists ensure_financial_account_is_active on public.financial_account_movements;
create trigger ensure_financial_account_is_active
before insert or update on public.financial_account_movements
for each row execute function public.ensure_financial_account_is_active();

drop trigger if exists ensure_financial_account_is_active on public.sales;
create trigger ensure_financial_account_is_active
before insert or update on public.sales
for each row execute function public.ensure_financial_account_is_active();

drop trigger if exists ensure_financial_account_is_active on public.purchases;
create trigger ensure_financial_account_is_active
before insert or update on public.purchases
for each row execute function public.ensure_financial_account_is_active();

drop trigger if exists ensure_financial_account_is_active on public.expenses;
create trigger ensure_financial_account_is_active
before insert or update on public.expenses
for each row execute function public.ensure_financial_account_is_active();

drop trigger if exists ensure_financial_account_is_active on public.additional_incomes;
create trigger ensure_financial_account_is_active
before insert or update on public.additional_incomes
for each row execute function public.ensure_financial_account_is_active();

drop trigger if exists ensure_financial_account_is_active on public.business_loans;
create trigger ensure_financial_account_is_active
before insert or update on public.business_loans
for each row execute function public.ensure_financial_account_is_active();

drop trigger if exists ensure_financial_account_is_active on public.business_loan_repayments;
create trigger ensure_financial_account_is_active
before insert or update on public.business_loan_repayments
for each row execute function public.ensure_financial_account_is_active();

create or replace view public.financial_journal
with (security_invoker = true)
as
select
  s.id as source_id,
  'sale'::text as source_type,
  coalesce(s.paid_at::date, s.invoice_date) as entry_date,
  coalesce(s.invoice_number, 'Venta') as reference,
  s.customer_name as description,
  s.total as amount,
  s.payment_method,
  s.payment_status as status,
  case when s.payment_status = 'paid'
    then coalesce(s.financial_account_id, case when s.payment_method = 'cash' then 'cash' else 'unassigned-bank' end)
    else null
  end as account_id,
  (s.payment_status = 'paid') as affects_balance
from public.sales s
where s.status = 'issued'

union all

select
  e.id, 'expense', coalesce(e.paid_at::date, e.expense_date),
  e.category, e.description, -e.amount, e.payment_method, e.payment_status,
  case when e.payment_status = 'paid'
    then coalesce(e.financial_account_id, case when e.payment_method = 'cash' then 'cash' else 'unassigned-bank' end)
    else null
  end,
  (e.payment_status = 'paid')
from public.expenses e

union all

select
  i.id, 'income', coalesce(i.paid_at::date, i.income_date),
  'Ingreso', i.concept, i.amount, i.payment_method, i.payment_status,
  case when i.payment_status = 'paid'
    then coalesce(i.financial_account_id, case when i.payment_method = 'cash' then 'cash' else 'unassigned-bank' end)
    else null
  end,
  (i.payment_status = 'paid')
from public.additional_incomes i

union all

select
  p.id, 'purchase', coalesce(p.paid_at::date, p.purchase_date),
  p.purchase_number, p.supplier_name, -p.total, p.payment_method, p.payment_status,
  case when p.payment_status = 'paid'
    then coalesce(p.financial_account_id, case when p.payment_method = 'cash' then 'cash' else 'unassigned-bank' end)
    else null
  end,
  (p.payment_status = 'paid')
from public.purchases p

union all

select
  l.id, 'loan', l.loan_date, 'Préstamo', l.description, -l.principal,
  'cash'::text, 'paid'::text, coalesce(l.financial_account_id, 'cash'), true
from public.business_loans l

union all

select
  r.id, 'loan_repayment', r.payment_date, 'Devolución de préstamo',
  l.description, r.amount, 'cash'::text, 'paid'::text,
  coalesce(r.financial_account_id, 'cash'), true
from public.business_loan_repayments r
join public.business_loans l on l.id = r.business_loan_id

union all

select
  m.id, 'manual_movement', m.movement_date,
  case when m.direction = 'inflow' then 'Entrada manual' else 'Salida manual' end,
  m.description,
  case when m.direction = 'inflow' then m.amount else -m.amount end,
  'manual'::text, 'paid'::text, m.account_id, true
from public.financial_account_movements m;

grant select on public.financial_journal to authenticated;

create or replace function public.delete_financial_account(
  p_account_code text,
  p_access_code text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account_type text;
  v_used boolean;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para administrar cuentas bancarias.';
  end if;
  if p_access_code is distinct from '8863' then
    raise exception 'La clave de acceso no es válida.';
  end if;

  select account_type into v_account_type
  from public.financial_accounts
  where code = p_account_code
  for update;

  if not found or v_account_type <> 'bank' then
    raise exception 'No se encontró la cuenta bancaria.';
  end if;

  select
    exists (select 1 from public.financial_account_movements where account_id = p_account_code)
    or exists (select 1 from public.sales where financial_account_id = p_account_code)
    or exists (select 1 from public.expenses where financial_account_id = p_account_code)
    or exists (select 1 from public.additional_incomes where financial_account_id = p_account_code)
    or exists (select 1 from public.purchases where financial_account_id = p_account_code)
    or exists (select 1 from public.business_loans where financial_account_id = p_account_code)
    or exists (select 1 from public.business_loan_repayments where financial_account_id = p_account_code)
  into v_used;

  if v_used then
    update public.financial_accounts set active = false where code = p_account_code;
    return 'deactivated';
  end if;

  delete from public.financial_accounts where code = p_account_code;
  return 'deleted';
end;
$$;

revoke all on function public.delete_financial_account(text, text) from public;
grant execute on function public.delete_financial_account(text, text) to authenticated;
