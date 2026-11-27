# Fragancia y Miel · Administración

Panel administrativo para inventario, producción, facturación, compras y catálogo web.

## Desarrollo

1. Instala dependencias con `npm ci`.
2. Crea `.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
3. Inicia el servidor con `npm run dev`.

El esquema y las funciones de Supabase están documentados en [`esquemabase.sql`](./esquemabase.sql). No publiques archivos `.env` ni claves privadas.

Si faltan objetos de cotizaciones en Supabase, ejecuta las migraciones de [`migrations/`](./migrations) en Supabase > SQL Editor y en orden cronológico. Estas crean la función de numeración, las tablas de cotizaciones y actualizan la caché del esquema.
