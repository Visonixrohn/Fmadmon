# Fragancia y Miel · Administración

Panel administrativo para inventario, producción, facturación, compras y catálogo web.

## Desarrollo

1. Instala dependencias con `npm ci`.
2. Crea `.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
3. Inicia el servidor con `npm run dev`.

El esquema y las funciones de Supabase están documentados en [`esquemabase.sql`](./esquemabase.sql). No publiques archivos `.env` ni claves privadas.

Si la aplicación muestra que no encuentra `siguiente_numero_cotizacion`, ejecuta [`20261127_fix_siguiente_numero_cotizacion.sql`](./migrations/20261127_fix_siguiente_numero_cotizacion.sql) en Supabase > SQL Editor para instalar la función y actualizar la caché del esquema.
