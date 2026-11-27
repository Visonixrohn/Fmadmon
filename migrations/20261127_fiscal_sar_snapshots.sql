create table if not exists public.datos_facturacion (
  id uuid primary key default gen_random_uuid(),
  nombre text not null default '',
  nombre_comercial text,
  rtn text not null default '',
  direccion text,
  telefono text,
  email text,
  cai text,
  rango_inicio text,
  rango_fin text,
  fecha_limite date,
  prefijo_establecimiento text not null default '000',
  prefijo_punto_emision text not null default '001',
  prefijo_tipo_doc text not null default '01',
  correlativo_actual integer not null default 1,
  sucursal text,
  tasa_isv_15 numeric(5, 2) not null default 15,
  tasa_isv_18 numeric(5, 2) not null default 18,
  texto_legal text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.datos_facturacion
  add column if not exists sucursal text,
  add column if not exists nombre_comercial text,
  add column if not exists tasa_isv_15 numeric(5, 2) not null default 15,
  add column if not exists tasa_isv_18 numeric(5, 2) not null default 18,
  add column if not exists texto_legal text;

create table if not exists public.facturas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references auth.users(id) on delete set null,
  numero_factura text not null unique,
  cai text,
  fecha_emision date not null default current_date,
  fecha_hora_emision timestamptz not null default now(),
  fecha_limite date,
  cliente_nombre text not null,
  cliente_rtn text,
  cliente_direccion text,
  cliente_email text,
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
  no_orden_exenta text,
  no_constancia_exonerado text,
  no_registro_sag text,
  estado text not null default 'emitida',
  correlativo integer,
  rango_inicio text,
  rango_fin text,
  emisor_nombre text,
  emisor_nombre_comercial text,
  emisor_rtn text,
  emisor_direccion text,
  emisor_telefono text,
  emisor_email text,
  emisor_sucursal text,
  prefijo_establecimiento text,
  prefijo_punto_emision text,
  prefijo_tipo_doc text,
  tasa_isv_15 numeric(5, 2),
  tasa_isv_18 numeric(5, 2),
  texto_legal text,
  fiscal_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.facturas
  add column if not exists fecha_hora_emision timestamptz not null default now(),
  add column if not exists correlativo integer,
  add column if not exists rango_inicio text,
  add column if not exists rango_fin text,
  add column if not exists emisor_nombre text,
  add column if not exists emisor_nombre_comercial text,
  add column if not exists emisor_rtn text,
  add column if not exists emisor_direccion text,
  add column if not exists emisor_telefono text,
  add column if not exists emisor_email text,
  add column if not exists emisor_sucursal text,
  add column if not exists prefijo_establecimiento text,
  add column if not exists prefijo_punto_emision text,
  add column if not exists prefijo_tipo_doc text,
  add column if not exists tasa_isv_15 numeric(5, 2),
  add column if not exists tasa_isv_18 numeric(5, 2),
  add column if not exists texto_legal text,
  add column if not exists fiscal_snapshot jsonb not null default '{}'::jsonb;

create unique index if not exists facturas_numero_factura_uidx
  on public.facturas(numero_factura);

create table if not exists public.detalle_facturas (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid not null references public.facturas(id) on delete cascade,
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
  unique (factura_id, linea)
);

alter table public.datos_facturacion enable row level security;
alter table public.facturas enable row level security;
alter table public.detalle_facturas enable row level security;

drop policy if exists "Authenticated users manage fiscal settings" on public.datos_facturacion;
create policy "Authenticated users manage fiscal settings" on public.datos_facturacion
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users manage issued invoices" on public.facturas;
create policy "Authenticated users manage issued invoices" on public.facturas
  for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users manage issued invoice details" on public.detalle_facturas;
create policy "Authenticated users manage issued invoice details" on public.detalle_facturas
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete
  on public.datos_facturacion, public.facturas, public.detalle_facturas
  to authenticated;

create or replace function public.emitir_factura(p_factura jsonb, p_detalles jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_config public.datos_facturacion%rowtype;
  v_factura public.facturas%rowtype;
  v_linea jsonb;
  v_prefijo text;
  v_correlativo integer;
  v_inicio integer;
  v_fin integer;
  v_ultimo_emitido integer;
  v_numero text;
  v_emitida_en timestamptz := clock_timestamp();
  v_snapshot jsonb;
  v_line_number integer := 0;
  v_quantity numeric;
  v_unit_price numeric;
  v_discount numeric;
  v_line_subtotal numeric;
  v_line_isv numeric;
  v_line_rate numeric;
  v_subtotal numeric := 0;
  v_discount_total numeric := 0;
  v_exempt numeric := 0;
  v_exonerated numeric := 0;
  v_zero_rate numeric := 0;
  v_taxable_15 numeric := 0;
  v_isv_15 numeric := 0;
  v_taxable_18 numeric := 0;
  v_isv_18 numeric := 0;
begin
  if coalesce(jsonb_typeof(p_factura), '') <> 'object' then
    raise exception 'Los datos de la factura están incompletos.';
  end if;
  if coalesce(jsonb_typeof(p_detalles), '') <> 'array' then
    raise exception 'Las líneas de la factura deben enviarse como una lista.';
  end if;
  if jsonb_array_length(p_detalles) = 0 then
    raise exception 'Los datos de la factura o sus líneas están incompletos.';
  end if;

  select * into v_config
  from public.datos_facturacion
  order by updated_at desc nulls last
  limit 1
  for update;

  if not found then
    raise exception 'Configure los datos fiscales del SAR antes de emitir facturas.';
  end if;
  if coalesce(btrim(v_config.cai), '') = '' or v_config.fecha_limite is null then
    raise exception 'Configure el CAI y la fecha límite de emisión.';
  end if;
  if current_date > v_config.fecha_limite then
    raise exception 'La autorización CAI venció el %.', v_config.fecha_limite;
  end if;
  if coalesce(btrim(v_config.nombre), '') = '' or coalesce(btrim(v_config.rtn), '') = '' then
    raise exception 'Configure la razón social y el RTN del emisor.';
  end if;
  if v_config.rtn !~ '^[0-9]{14}$' then
    raise exception 'El RTN del emisor debe tener 14 dígitos.';
  end if;
  if coalesce(v_config.prefijo_establecimiento, '') !~ '^[0-9]{3}$'
     or coalesce(v_config.prefijo_punto_emision, '') !~ '^[0-9]{3}$'
     or coalesce(v_config.prefijo_tipo_doc, '') !~ '^[0-9]{2}$' then
    raise exception 'Los prefijos del correlativo no tienen el formato SAR requerido.';
  end if;
  if coalesce(v_config.rango_inicio, '') !~ '^[0-9]{3}-[0-9]{3}-[0-9]{2}-[0-9]{8}$'
     or coalesce(v_config.rango_fin, '') !~ '^[0-9]{3}-[0-9]{3}-[0-9]{2}-[0-9]{8}$' then
    raise exception 'El rango autorizado debe tener el formato XXX-XXX-XX-XXXXXXXX.';
  end if;

  v_prefijo := v_config.prefijo_establecimiento || '-' ||
    v_config.prefijo_punto_emision || '-' || v_config.prefijo_tipo_doc;
  if left(v_config.rango_inicio, 10) <> v_prefijo
     or left(v_config.rango_fin, 10) <> v_prefijo then
    raise exception 'El prefijo del rango autorizado debe coincidir con el establecimiento y punto de emisión.';
  end if;

  v_inicio := split_part(v_config.rango_inicio, '-', 4)::integer;
  v_fin := split_part(v_config.rango_fin, '-', 4)::integer;
  v_correlativo := v_config.correlativo_actual;
  if v_inicio > v_fin then
    raise exception 'El correlativo inicial del rango no puede superar el final.';
  end if;
  if v_correlativo is null or v_correlativo < v_inicio or v_correlativo > v_fin then
    raise exception 'El próximo correlativo está fuera del rango autorizado.';
  end if;
  if coalesce(v_config.tasa_isv_15, 15) < 0 or coalesce(v_config.tasa_isv_15, 15) > 100
     or coalesce(v_config.tasa_isv_18, 18) < 0 or coalesce(v_config.tasa_isv_18, 18) > 100 then
    raise exception 'Las tasas de ISV deben estar entre 0 y 100.';
  end if;

  select right(numero_factura, 8)::integer into v_ultimo_emitido
  from public.facturas
  where numero_factura ~ ('^' || v_prefijo || '-[0-9]{8}$')
  order by numero_factura desc
  limit 1;
  if v_ultimo_emitido is not null and v_correlativo <= v_ultimo_emitido then
    raise exception 'El próximo correlativo ya fue utilizado o duplicaría una factura existente.';
  end if;

  for v_linea in select value from jsonb_array_elements(p_detalles)
  loop
    v_quantity := (v_linea->>'cantidad')::numeric;
    v_unit_price := (v_linea->>'precio_unitario')::numeric;
    v_discount := coalesce((v_linea->>'descuento')::numeric, 0);
    if v_quantity <= 0 or v_unit_price < 0 or v_discount < 0 then
      raise exception 'La cantidad, el precio y el descuento de cada línea deben ser válidos.';
    end if;
    v_line_subtotal := round(v_quantity * v_unit_price - v_discount, 2);
    if v_line_subtotal < 0 then
      raise exception 'El descuento de una línea no puede superar su subtotal.';
    end if;

    case v_linea->>'tipo_gravamen'
      when 'gravado_15' then v_line_rate := coalesce(v_config.tasa_isv_15, 15);
      when 'gravado_18' then v_line_rate := coalesce(v_config.tasa_isv_18, 18);
      when 'exento' then v_line_rate := 0;
      when 'exonerado' then v_line_rate := 0;
      when 'tasa_cero' then v_line_rate := 0;
      else raise exception 'Tipo de gravamen no válido: %.', v_linea->>'tipo_gravamen';
    end case;
    v_line_isv := round(v_line_subtotal * v_line_rate / 100, 2);
    v_line_total := v_line_subtotal + v_line_isv;
    v_subtotal := v_subtotal + v_line_subtotal;
    v_discount_total := v_discount_total + v_discount;

    case v_linea->>'tipo_gravamen'
      when 'gravado_15' then
        v_taxable_15 := v_taxable_15 + v_line_subtotal;
        v_isv_15 := v_isv_15 + v_line_isv;
      when 'gravado_18' then
        v_taxable_18 := v_taxable_18 + v_line_subtotal;
        v_isv_18 := v_isv_18 + v_line_isv;
      when 'exento' then v_exempt := v_exempt + v_line_subtotal;
      when 'exonerado' then v_exonerated := v_exonerated + v_line_subtotal;
      when 'tasa_cero' then v_zero_rate := v_zero_rate + v_line_subtotal;
    end case;
  end loop;

  v_numero := v_prefijo || '-' || lpad(v_correlativo::text, 8, '0');
  v_snapshot := jsonb_build_object(
    'cai', v_config.cai,
    'rango_inicio', v_config.rango_inicio,
    'rango_fin', v_config.rango_fin,
    'correlativo', v_correlativo,
    'fecha_limite', v_config.fecha_limite,
    'fecha_hora_emision', v_emitida_en,
    'emisor', jsonb_build_object(
      'nombre', v_config.nombre,
      'nombre_comercial', coalesce(nullif(v_config.nombre_comercial, ''), v_config.nombre),
      'rtn', v_config.rtn,
      'direccion', v_config.direccion,
      'telefono', v_config.telefono,
      'email', v_config.email,
      'sucursal', v_config.sucursal,
      'prefijo_establecimiento', v_config.prefijo_establecimiento,
      'prefijo_punto_emision', v_config.prefijo_punto_emision,
      'prefijo_tipo_doc', v_config.prefijo_tipo_doc
    ),
    'cliente_rtn', p_factura->>'cliente_rtn',
    'tasas_isv', jsonb_build_object(
      'gravado_15', coalesce(v_config.tasa_isv_15, 15),
      'gravado_18', coalesce(v_config.tasa_isv_18, 18)
    ),
    'texto_legal', v_config.texto_legal,
    'exoneracion', jsonb_build_object(
      'no_orden_exenta', p_factura->>'no_orden_exenta',
      'no_constancia_exonerado', p_factura->>'no_constancia_exonerado',
      'no_registro_sag', p_factura->>'no_registro_sag'
    )
  );

  insert into public.facturas (
    numero_factura, cai, fecha_emision, fecha_hora_emision, fecha_limite,
    cliente_nombre, cliente_rtn, cliente_direccion, cliente_email,
    subtotal, descuento_total, valores_exentos, valores_exonerados,
    valores_tasa_cero, monto_gravable_15, isv_15, monto_gravable_18, isv_18,
    total, no_orden_exenta, no_constancia_exonerado, no_registro_sag, estado,
    correlativo, rango_inicio, rango_fin, emisor_nombre, emisor_nombre_comercial, emisor_rtn,
    emisor_direccion, emisor_telefono, emisor_email, emisor_sucursal,
    prefijo_establecimiento, prefijo_punto_emision, prefijo_tipo_doc,
    tasa_isv_15, tasa_isv_18, texto_legal, fiscal_snapshot
  ) values (
    v_numero, v_config.cai, v_emitida_en::date, v_emitida_en, v_config.fecha_limite,
    p_factura->>'cliente_nombre', nullif(p_factura->>'cliente_rtn', ''),
    nullif(p_factura->>'cliente_direccion', ''), nullif(p_factura->>'cliente_email', ''),
    v_subtotal, v_discount_total, v_exempt, v_exonerated, v_zero_rate,
    v_taxable_15, v_isv_15, v_taxable_18, v_isv_18,
    v_subtotal + v_isv_15 + v_isv_18,
    nullif(p_factura->>'no_orden_exenta', ''),
    nullif(p_factura->>'no_constancia_exonerado', ''),
    nullif(p_factura->>'no_registro_sag', ''),
    coalesce(nullif(p_factura->>'estado', ''), 'emitida'),
    v_correlativo, v_config.rango_inicio, v_config.rango_fin,
    v_config.nombre, coalesce(nullif(v_config.nombre_comercial, ''), v_config.nombre),
    v_config.rtn, v_config.direccion, v_config.telefono,
    v_config.email, v_config.sucursal, v_config.prefijo_establecimiento,
    v_config.prefijo_punto_emision, v_config.prefijo_tipo_doc,
    coalesce(v_config.tasa_isv_15, 15), coalesce(v_config.tasa_isv_18, 18),
    v_config.texto_legal, v_snapshot
  ) returning * into v_factura;

  v_line_number := 0;
  for v_linea in select value from jsonb_array_elements(p_detalles)
  loop
    v_line_number := v_line_number + 1;
    v_quantity := (v_linea->>'cantidad')::numeric;
    v_unit_price := (v_linea->>'precio_unitario')::numeric;
    v_discount := coalesce((v_linea->>'descuento')::numeric, 0);
    v_line_subtotal := round(v_quantity * v_unit_price - v_discount, 2);
    case v_linea->>'tipo_gravamen'
      when 'gravado_15' then v_line_rate := coalesce(v_config.tasa_isv_15, 15);
      when 'gravado_18' then v_line_rate := coalesce(v_config.tasa_isv_18, 18);
      else v_line_rate := 0;
    end case;
    v_line_isv := round(v_line_subtotal * v_line_rate / 100, 2);
    insert into public.detalle_facturas (
      factura_id, linea, descripcion, cantidad, precio_unitario, descuento,
      tipo_gravamen, subtotal_linea, isv_linea, total_linea
    ) values (
      v_factura.id,
      coalesce((v_linea->>'linea')::integer, v_line_number),
      v_linea->>'descripcion',
      (v_linea->>'cantidad')::numeric,
      (v_linea->>'precio_unitario')::numeric,
      coalesce((v_linea->>'descuento')::numeric, 0),
      v_linea->>'tipo_gravamen',
      v_line_subtotal,
      v_line_isv,
      v_line_subtotal + v_line_isv
    );
  end loop;

  update public.datos_facturacion
  set correlativo_actual = v_correlativo + 1,
      updated_at = v_emitida_en
  where id = v_config.id;

  return to_jsonb(v_factura);
end;
$$;

revoke all on function public.emitir_factura(jsonb, jsonb) from public;
grant execute on function public.emitir_factura(jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
