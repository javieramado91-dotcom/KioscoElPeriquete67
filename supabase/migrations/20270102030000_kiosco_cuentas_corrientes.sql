-- Cuentas corrientes: corregir movimientos, medio de pago, archivar clientes y
-- saldos calculados en la base.
--
-- Solo agrega: no cambia ni borra filas existentes, y la versión anterior de la
-- pantalla sigue funcionando con esta migración aplicada. Se aplica ANTES de
-- publicar la pantalla nueva. Para deshacerla:
-- supabase/reversiones/20270102030000_kiosco_cuentas_corrientes.sql

-- ---------- Columnas nuevas ----------
-- medio: con qué pagó. Vacío en los fiados y en los pagos anteriores.
-- corregido_en / monto_original: rastro de las correcciones (los pone la base).
ALTER TABLE kiosco.movimientos
  ADD COLUMN medio text,
  ADD COLUMN corregido_en timestamptz,
  ADD COLUMN monto_original numeric;

-- Un cliente archivado sale de la lista, pero su historial queda.
ALTER TABLE kiosco.clientes
  ADD COLUMN archivado boolean NOT NULL DEFAULT false;

-- NOT VALID: vale para lo que se cargue desde ahora, sin revisar lo viejo.
ALTER TABLE kiosco.movimientos
  ADD CONSTRAINT movimientos_medio_check
    CHECK (medio IS NULL OR medio IN ('efectivo', 'transferencia')) NOT VALID,
  ADD CONSTRAINT movimientos_tipo_check
    CHECK (tipo IS NOT NULL AND tipo IN ('cargo', 'pago')) NOT VALID,
  ADD CONSTRAINT movimientos_monto_check
    CHECK (monto IS NOT NULL AND monto > 0) NOT VALID;

-- ---------- Rastro de correcciones ----------
CREATE FUNCTION kiosco_private.marcar_movimiento_corregido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.monto IS DISTINCT FROM OLD.monto THEN
    NEW.monto_original := COALESCE(OLD.monto_original, OLD.monto);
  END IF;
  IF (NEW.monto, NEW.tipo, NEW.fecha) IS DISTINCT FROM (OLD.monto, OLD.tipo, OLD.fecha) THEN
    NEW.corregido_en := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION kiosco_private.marcar_movimiento_corregido()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER movimientos_marcar_corregido
  BEFORE UPDATE ON kiosco.movimientos
  FOR EACH ROW
  EXECUTE FUNCTION kiosco_private.marcar_movimiento_corregido();

-- ---------- Permisos ----------
CREATE POLICY movimientos_update_miembros
  ON kiosco.movimientos FOR UPDATE TO authenticated
  USING (kiosco_private.es_miembro_activo())
  WITH CHECK (kiosco_private.es_miembro_activo());

GRANT SELECT (medio, corregido_en, monto_original) ON kiosco.movimientos TO authenticated;
-- El id lo elige la pantalla: si se corta internet y se reintenta, no se duplica.
GRANT INSERT (id, medio) ON kiosco.movimientos TO authenticated;
GRANT UPDATE (tipo, monto, detalle, fecha, medio) ON kiosco.movimientos TO authenticated;

GRANT SELECT (archivado) ON kiosco.clientes TO authenticated;
GRANT INSERT (id) ON kiosco.clientes TO authenticated;
GRANT UPDATE (archivado) ON kiosco.clientes TO authenticated;

-- ---------- Saldos ----------
-- Sumar en la base evita el tope de 1000 filas por pedido de la API, que con el
-- tiempo daría saldos equivocados. security_invoker: valen las mismas reglas de
-- acceso que en las tablas.
CREATE VIEW kiosco.cuentas
WITH (security_invoker = true)
AS
SELECT
  c.id,
  c.nombre,
  c.telefono,
  c.notas,
  c.archivado,
  c.fecha_creacion,
  COALESCE(m.fiado, 0) AS fiado,
  COALESCE(m.pagado, 0) AS pagado,
  COALESCE(m.fiado, 0) - COALESCE(m.pagado, 0) AS saldo,
  COALESCE(m.cantidad, 0) AS movimientos,
  m.ultimo_movimiento,
  m.ultimo_pago,
  COALESCE(n.pendientes, 0) AS anotaciones
FROM kiosco.clientes AS c
LEFT JOIN (
  SELECT
    cliente_id,
    SUM(monto) FILTER (WHERE tipo IS DISTINCT FROM 'pago') AS fiado,
    SUM(monto) FILTER (WHERE tipo = 'pago') AS pagado,
    COUNT(*) AS cantidad,
    MAX(fecha_creacion) AS ultimo_movimiento,
    MAX(fecha) FILTER (WHERE tipo = 'pago') AS ultimo_pago
  FROM kiosco.movimientos
  GROUP BY cliente_id
) AS m ON m.cliente_id = c.id
LEFT JOIN (
  SELECT cliente_id, COUNT(*) AS pendientes
  FROM kiosco.notas
  WHERE hecho IS NOT TRUE
  GROUP BY cliente_id
) AS n ON n.cliente_id = c.id;

REVOKE ALL ON kiosco.cuentas FROM PUBLIC, anon;
GRANT SELECT ON kiosco.cuentas TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
