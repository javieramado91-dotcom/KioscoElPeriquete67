-- Deshace 20270102050000_kiosco_ventas.sql. Antes, volver la pantalla a la versión
-- anterior (la de Ventas necesita esto).
-- Quedan: lo que las ventas sumaron en la caja y en las cuentas, y los productos
-- sin código. Se pierden el detalle de los tickets y la marca "por peso" (el
-- precio por kilo queda como precio): si hace falta, exportarlos antes.
BEGIN;
CREATE OR REPLACE FUNCTION kiosco.caja_estado(p_todo boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH c AS (
    SELECT * FROM kiosco.cajas ORDER BY (cerrada_en IS NULL) DESC, fecha DESC LIMIT 1
  ), r AS MATERIALIZED (
    SELECT x.*, row_number() OVER (ORDER BY x.anotado_en DESC, x.id) AS n
    FROM c CROSS JOIN LATERAL kiosco_private.caja_renglones(c.id) AS x
  )
  SELECT jsonb_build_object(
    'caja', (SELECT jsonb_build_object('id', c.id, 'fecha', c.fecha,
               'abierta_en', c.abierta_en, 'cerrada_en', c.cerrada_en) FROM c),
    'total', COALESCE(sum(r.monto) FILTER (WHERE r.anulado_en IS NULL), 0),
    'cantidad', count(*) FILTER (WHERE r.anulado_en IS NULL),
    'completo', count(*) <= 30 OR p_todo,
    'ingresos', COALESCE(jsonb_agg(to_jsonb(r) - 'n' ORDER BY r.n) FILTER (WHERE p_todo OR r.n <= 30), '[]'::jsonb)
  )
  FROM r
$$;
DROP FUNCTION IF EXISTS kiosco.venta_anular(text);
DROP FUNCTION IF EXISTS kiosco.venta_guardar(jsonb);
DROP FUNCTION IF EXISTS kiosco_private.caja_para_venta(timestamptz, text);
DROP TABLE IF EXISTS kiosco.ventas;
ALTER TABLE kiosco.productos DROP COLUMN IF EXISTS por_peso;
NOTIFY pgrst, 'reload schema';
COMMIT;
