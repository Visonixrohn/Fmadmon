alter table public.sales
  add column if not exists customer_rtn text,
  add column if not exists customer_address text,
  add column if not exists customer_email text,
  add column if not exists valid_until date,
  add column if not exists notes text,
  add column if not exists conditions text;
