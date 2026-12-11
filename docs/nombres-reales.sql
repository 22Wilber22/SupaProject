-- EJEMPLO PARA REVISIÓN MANUAL. No ejecutado por el asistente.
-- Verificá primero ID, ruta y secuencia contra tu inventario de paradas.
-- Reemplazá los NULL por valores verificados y el texto por el nombre real.
-- La plantilla sin modificar no actualiza ninguna fila. No inventa nombres.
BEGIN;
WITH nombres (id, route_id, seq, name) AS (
  VALUES (NULL::bigint, NULL::bigint, NULL::integer, 'REEMPLAZÁ CON NOMBRE VERIFICADO'::text)
)
UPDATE public.stops AS parada
SET name = nombres.name
FROM nombres
WHERE parada.id = nombres.id
  AND parada.route_id = nombres.route_id
  AND parada.seq = nombres.seq
  AND nombres.name <> 'REEMPLAZÁ CON NOMBRE VERIFICADO'
RETURNING parada.id, parada.route_id, parada.seq, parada.name;
-- Revisá el resultado. ROLLBACK evita persistir cambios incluso en una prueba manual.
ROLLBACK;
-- Solo el responsable de datos puede decidir reemplazar ROLLBACK por COMMIT.
