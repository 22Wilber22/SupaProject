# Probar el SQL en un Postgres local

Nunca contra producción. Con Postgres 16 instalado:

```bash
initdb -D /tmp/pg/data -U postgres -A trust
pg_ctl -D /tmp/pg/data -o "-p 55432 -k /tmp/pg" -l /tmp/pg/log start
P="psql -h /tmp/pg -p 55432 -U postgres -v ON_ERROR_STOP=1"
$P -f supabase/pruebas/mock-supabase.sql
$P -f supabase/schema.sql
$P -f supabase/pruebas/datos-motoristas.sql
$P -f supabase/trayecto-102.sql          # correrlo dos veces: debe pasar igual
psql -h /tmp/pg -p 55432 -U postgres -f supabase/pruebas/trayecto-rls.sql
```

(`initdb` y `pg_ctl` no corren como root: usar el usuario `postgres`.)
`aviso-en-vivo.sql` necesita el esquema `realtime` de Supabase y no se puede probar así.
