drop function if exists public.repay_business_loan(uuid, numeric, date);

create or replace function public.repay_business_loan(
  p_business_loan_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_financial_account_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_principal numeric;
  v_repaid numeric;
  v_loan_date date;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para registrar un abono.';
  end if;
  if p_amount is null or p_amount <= 0 or p_payment_date is null then
    raise exception 'Ingresa un importe y una fecha válidos.';
  end if;
  if p_financial_account_id is null or not exists (
    select 1
    from public.financial_accounts
    where code = p_financial_account_id
      and account_type in ('cash', 'bank')
      and active
  ) then
    raise exception 'Selecciona una cuenta activa de efectivo o banco.';
  end if;

  select principal, loan_date into v_principal, v_loan_date
  from public.business_loans
  where id = p_business_loan_id
  for update;
  if not found then
    raise exception 'No se encontró el préstamo.';
  end if;
  if p_payment_date < v_loan_date then
    raise exception 'La fecha del abono no puede ser anterior a la fecha del préstamo.';
  end if;

  select coalesce(sum(amount), 0) into v_repaid
  from public.business_loan_repayments
  where business_loan_id = p_business_loan_id;
  if v_repaid + p_amount > v_principal then
    raise exception 'El abono supera el saldo pendiente de L %.',
      pg_catalog.to_char(v_principal - v_repaid, 'FM999999999990.00');
  end if;

  insert into public.business_loan_repayments (
    business_loan_id,
    amount,
    payment_date,
    financial_account_id
  )
  values (p_business_loan_id, p_amount, p_payment_date, p_financial_account_id);
end;
$$;

revoke all on function public.repay_business_loan(uuid, numeric, date, text) from public;
grant execute on function public.repay_business_loan(uuid, numeric, date, text) to authenticated;

notify pgrst, 'reload schema';
