-- Cuentas para conciliacion de caja y bancos.
create table if not exists public.financial_accounts (
  code text primary key,
  account_type text not null check (account_type in ('cash', 'bank', 'unassigned')),
  name text not null check (length(btrim(name)) > 0),
  account_number text,
  opening_balance numeric(14, 2) not null default 0,
  reported_balance numeric(14, 2),
  reported_date date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.financial_accounts
  add column if not exists reported_date date;

insert into public.financial_accounts (code, account_type, name, opening_balance)
select 'cash', 'cash', 'Efectivo', opening_cash
from public.finance_settings
where id = 1
on conflict (code) do nothing;

insert into public.financial_accounts (code, account_type, name)
values ('unassigned-bank', 'unassigned', 'Banco por identificar')
on conflict (code) do nothing;

alter table public.sales
  add column if not exists financial_account_id text references public.financial_accounts(code) on delete set null;
alter table public.expenses
  add column if not exists financial_account_id text references public.financial_accounts(code) on delete set null;
alter table public.additional_incomes
  add column if not exists financial_account_id text references public.financial_accounts(code) on delete set null;
alter table public.purchases
  add column if not exists financial_account_id text references public.financial_accounts(code) on delete set null;
alter table public.business_loans
  add column if not exists financial_account_id text references public.financial_accounts(code) on delete set null;
alter table public.business_loan_repayments
  add column if not exists financial_account_id text references public.financial_accounts(code) on delete set null;

alter table public.financial_accounts enable row level security;
drop policy if exists "Authenticated users manage financial accounts" on public.financial_accounts;
create policy "Authenticated users manage financial accounts" on public.financial_accounts
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.financial_accounts to authenticated;

-- This view presents existing and future records without copying historical
-- transactions into a second table or double-counting them.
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
join public.business_loans l on l.id = r.business_loan_id;

grant select on public.financial_journal to authenticated;
