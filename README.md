# Fragancia y Miel · Administración

Panel administrativo para inventario, producción, facturación, compras y catálogo web.

## Desarrollo

1. Instala dependencias con `npm ci`.
2. Crea `.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
3. Inicia el servidor con `npm run dev`.

El esquema y las funciones de Supabase están documentados en [`esquemabase.sql`](./esquemabase.sql). No publiques archivos `.env` ni claves privadas.

Para habilitar el inventario de activos fijos, ejecuta [`shemasbase2.sql`](./shemasbase2.sql) en Supabase > SQL Editor después de `esquemabase.sql`. Este script agrega los campos de costo y control del activo, las tomas de inventario, asignaciones a establecimientos y el registro de activos dañados, perdidos o regalados.

Si faltan objetos de cotizaciones en Supabase, ejecuta las migraciones de [`migrations/`](./migrations) en Supabase > SQL Editor y en orden cronológico. Estas crean la función de numeración, las tablas de cotizaciones y actualizan la caché del esquema.

Para habilitar la conciliación de caja y bancos y el libro diario, ejecuta [`20261128_financial_treasury_journal.sql`](./migrations/20261128_financial_treasury_journal.sql) en Supabase > SQL Editor. La vista del diario incluye los movimientos históricos existentes sin copiarlos ni duplicarlos. Registra las cuentas bancarias y asigna los pagos transferidos desde el libro diario para separar sus saldos.

Para registrar movimientos manuales por cuenta y administrar la baja segura de bancos, ejecuta [`20261129_treasury_account_movements.sql`](./migrations/20261129_treasury_account_movements.sql) después de la migración anterior.

Para asignar préstamos y sus devoluciones a la cuenta de efectivo o banco correspondiente, ejecuta [`20261130_loan_account_selection.sql`](./migrations/20261130_loan_account_selection.sql) después de las migraciones de tesorería.

Para transferir entre cuentas de efectivo y bancos y reflejar ambos lados de forma compensada en el libro diario, ejecuta [`20261208_treasury_account_transfers.sql`](./migrations/20261208_treasury_account_transfers.sql) después de las migraciones anteriores.
