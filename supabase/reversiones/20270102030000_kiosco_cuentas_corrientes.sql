-- Deshace la migración 20270102030000_kiosco_cuentas_corrientes.
--
-- OJO: normalmente NO hace falta. Si la pantalla nueva falla, alcanza con volver
-- al deploy anterior en Vercel: la pantalla vieja funciona igual con la migración
-- puesta. Esto borra con qué pagó cada cliente, el rastro de las correcciones y
-- la marca de archivado; los clientes, los fiados y los pagos quedan.
-- Primero volver la pantalla, después correr esto.

BEGIN;

DROP VIEW kiosco.cuentas;

REVOKE INSERT (id), UPDATE (archivado) ON kiosco.clientes FROM authenticated;
REVOKE INSERT (id), UPDATE (tipo, monto, detalle, fecha) ON kiosco.movimientos FROM authenticated;
DROP POLICY movimientos_update_miembros ON kiosco.movimientos;

DROP TRIGGER movimientos_marcar_corregido ON kiosco.movimientos;
DROP FUNCTION kiosco_private.marcar_movimiento_corregido();

ALTER TABLE kiosco.movimientos
  DROP CONSTRAINT movimientos_medio_check,
  DROP CONSTRAINT movimientos_tipo_check,
  DROP CONSTRAINT movimientos_monto_check,
  DROP COLUMN medio,
  DROP COLUMN corregido_en,
  DROP COLUMN monto_original;

ALTER TABLE kiosco.clientes DROP COLUMN archivado;

NOTIFY pgrst, 'reload schema';

COMMIT;
