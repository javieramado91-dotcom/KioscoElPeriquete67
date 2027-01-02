-- Deshace 20270102040000_kiosco_caja_diaria.sql.
-- Las ganancias que dejó la caja se conservan: son los totales de cada día.
-- Se pierde el detalle de ingresos; si hace falta, exportarlo antes.
BEGIN;
DROP FUNCTION IF EXISTS kiosco.caja_cerrar(text, numeric, text);
DROP FUNCTION IF EXISTS kiosco.caja_corregir(text, numeric, boolean);
DROP FUNCTION IF EXISTS kiosco.caja_anotar(text, text, numeric, timestamptz);
DROP FUNCTION IF EXISTS kiosco.caja_abrir(boolean);
DROP FUNCTION IF EXISTS kiosco.caja_estado(boolean);
DROP FUNCTION IF EXISTS kiosco_private.caja_recalcular(kiosco.cajas, text);
DROP FUNCTION IF EXISTS kiosco_private.caja_llevar_a_ganancias(kiosco.cajas, numeric, text, boolean);
DROP FUNCTION IF EXISTS kiosco_private.caja_sumar(text);
DROP FUNCTION IF EXISTS kiosco_private.caja_renglones(text);
DROP FUNCTION IF EXISTS kiosco_private.caja_exigir_miembro();
DROP FUNCTION IF EXISTS kiosco_private.caja_ahora();
DROP TABLE IF EXISTS kiosco.caja_ingresos;
DROP TABLE IF EXISTS kiosco.cajas;
NOTIFY pgrst, 'reload schema';
COMMIT;
