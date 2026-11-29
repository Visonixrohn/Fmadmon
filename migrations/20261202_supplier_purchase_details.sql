alter table public.suppliers
  add column if not exists email text,
  add column if not exists bank_account_numbers text;

alter table public.purchases
  add column if not exists supplier_invoice_number text,
  add column if not exists notes text;
