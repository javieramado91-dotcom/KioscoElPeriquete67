-- Kiosco El Periquete: dedicated schema in the existing shared Supabase project.
-- Prode and Barberia objects remain in their current schemas/names so their
-- already-deployed clients keep working unchanged.

CREATE SCHEMA kiosco;
REVOKE ALL ON SCHEMA kiosco FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA kiosco TO authenticated, service_role;

-- Private helpers are not exposed through the Data API.
CREATE SCHEMA kiosco_private;
REVOKE ALL ON SCHEMA kiosco_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA kiosco_private TO authenticated, service_role;

CREATE TABLE kiosco.usuarios (
  id text PRIMARY KEY,
  nombre text,
  email text,
  rol text NOT NULL DEFAULT 'usuario' CHECK (rol IN ('admin', 'usuario')),
  activo boolean NOT NULL DEFAULT true,
  fecha_creacion timestamptz DEFAULT now(),
  datos_origen jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE kiosco.ganancias (
  id text PRIMARY KEY,
  fecha text NOT NULL UNIQUE,
  monto numeric,
  observacion text,
  creado_por text,
  fecha_creacion timestamptz DEFAULT now(),
  datos_origen jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE kiosco.productos (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  nombre text,
  marca text,
  detalle text,
  precio numeric,
  cantidad numeric,
  codigo_barras text,
  rubro text,
  tiene_vencimiento boolean,
  fecha_vencimiento text,
  perecedero boolean,
  creado_por text,
  fecha_creacion timestamptz DEFAULT now(),
  datos_origen jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE kiosco.clientes (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  nombre text,
  telefono text,
  notas text,
  creado_por text,
  fecha_creacion timestamptz DEFAULT now(),
  datos_origen jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Firestore did not enforce foreign keys. Keep client_id as a logical
-- relationship so legacy orphaned movements/notes remain importable and the
-- current delete flow can remove records in its existing order.
CREATE TABLE kiosco.movimientos (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  cliente_id text,
  tipo text,
  monto numeric,
  detalle text,
  fecha text,
  creado_por text,
  fecha_creacion timestamptz DEFAULT now(),
  datos_origen jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE kiosco.notas (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  cliente_id text,
  texto text,
  hecho boolean,
  creado_por text,
  fecha_creacion timestamptz DEFAULT now(),
  datos_origen jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX productos_nombre_idx ON kiosco.productos (nombre);
CREATE INDEX clientes_nombre_idx ON kiosco.clientes (nombre);
CREATE INDEX movimientos_cliente_fecha_idx ON kiosco.movimientos (cliente_id, fecha DESC);
CREATE INDEX notas_cliente_fecha_idx ON kiosco.notas (cliente_id, fecha_creacion DESC);

-- The Firestore client removed these legacy keys when a product was edited.
-- Keep that cleanup behavior even though the old fields now live in JSONB.
CREATE OR REPLACE FUNCTION kiosco_private.limpiar_campos_legacy_producto()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.datos_origen := COALESCE(NEW.datos_origen, '{}'::jsonb) - ARRAY[
    'perecedero',
    'tipo_vencimiento',
    'clasificacion_origen',
    'clasificacion_confianza',
    'clasificacion_razon'
  ];
  RETURN NEW;
END;
$$;

CREATE TRIGGER productos_limpiar_campos_legacy
  BEFORE UPDATE ON kiosco.productos
  FOR EACH ROW
  EXECUTE FUNCTION kiosco_private.limpiar_campos_legacy_producto();

REVOKE ALL ON FUNCTION kiosco_private.limpiar_campos_legacy_producto()
  FROM PUBLIC, anon, authenticated, service_role;

-- Firebase UID values are text, not necessarily UUIDs. These definer helpers
-- avoid recursive RLS lookups on kiosco.usuarios and use a fixed search_path.
CREATE OR REPLACE FUNCTION kiosco_private.es_token_firebase_kiosco()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT COALESCE(
    ((SELECT auth.jwt()) ->> 'iss') = 'https://securetoken.google.com/kioscoelperiquete67'
    AND ((SELECT auth.jwt()) ->> 'aud') = 'kioscoelperiquete67',
    false
  );
$$;

CREATE OR REPLACE FUNCTION kiosco_private.es_miembro_activo()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    kiosco_private.es_token_firebase_kiosco()
    AND ((SELECT auth.jwt()) ->> 'app') = 'kiosco'
    AND EXISTS (
      SELECT 1
      FROM kiosco.usuarios AS u
      WHERE u.id = ((SELECT auth.jwt()) ->> 'sub')
        AND u.activo IS TRUE
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION kiosco_private.es_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    kiosco_private.es_token_firebase_kiosco()
    AND ((SELECT auth.jwt()) ->> 'app') = 'kiosco'
    AND EXISTS (
      SELECT 1
      FROM kiosco.usuarios AS u
      WHERE u.id = ((SELECT auth.jwt()) ->> 'sub')
        AND u.activo IS TRUE
        AND u.rol = 'admin'
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION kiosco_private.es_token_firebase_kiosco() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION kiosco_private.es_miembro_activo() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION kiosco_private.es_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION kiosco_private.es_token_firebase_kiosco() TO authenticated;
GRANT EXECUTE ON FUNCTION kiosco_private.es_miembro_activo() TO authenticated;
GRANT EXECUTE ON FUNCTION kiosco_private.es_admin() TO authenticated;

ALTER TABLE kiosco.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE kiosco.ganancias ENABLE ROW LEVEL SECURITY;
ALTER TABLE kiosco.productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE kiosco.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE kiosco.movimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE kiosco.notas ENABLE ROW LEVEL SECURITY;

CREATE POLICY usuarios_select_propio
  ON kiosco.usuarios FOR SELECT TO authenticated
  USING (
    kiosco_private.es_miembro_activo()
    AND id = ((SELECT auth.jwt()) ->> 'sub')
  );

CREATE POLICY ganancias_select_miembros
  ON kiosco.ganancias FOR SELECT TO authenticated
  USING (kiosco_private.es_miembro_activo());
CREATE POLICY ganancias_insert_miembros
  ON kiosco.ganancias FOR INSERT TO authenticated
  WITH CHECK (
    kiosco_private.es_miembro_activo()
    AND creado_por = ((SELECT auth.jwt()) ->> 'sub')
  );
CREATE POLICY ganancias_delete_admin
  ON kiosco.ganancias FOR DELETE TO authenticated
  USING (kiosco_private.es_admin());

CREATE POLICY productos_select_miembros
  ON kiosco.productos FOR SELECT TO authenticated
  USING (kiosco_private.es_miembro_activo());
CREATE POLICY productos_insert_miembros
  ON kiosco.productos FOR INSERT TO authenticated
  WITH CHECK (
    kiosco_private.es_miembro_activo()
    AND creado_por = ((SELECT auth.jwt()) ->> 'sub')
  );
CREATE POLICY productos_update_miembros
  ON kiosco.productos FOR UPDATE TO authenticated
  USING (kiosco_private.es_miembro_activo())
  WITH CHECK (kiosco_private.es_miembro_activo());
CREATE POLICY productos_delete_admin
  ON kiosco.productos FOR DELETE TO authenticated
  USING (kiosco_private.es_admin());

CREATE POLICY clientes_select_miembros
  ON kiosco.clientes FOR SELECT TO authenticated
  USING (kiosco_private.es_miembro_activo());
CREATE POLICY clientes_insert_miembros
  ON kiosco.clientes FOR INSERT TO authenticated
  WITH CHECK (
    kiosco_private.es_miembro_activo()
    AND creado_por = ((SELECT auth.jwt()) ->> 'sub')
  );
CREATE POLICY clientes_update_miembros
  ON kiosco.clientes FOR UPDATE TO authenticated
  USING (kiosco_private.es_miembro_activo())
  WITH CHECK (kiosco_private.es_miembro_activo());
CREATE POLICY clientes_delete_admin
  ON kiosco.clientes FOR DELETE TO authenticated
  USING (kiosco_private.es_admin());

CREATE POLICY movimientos_select_miembros
  ON kiosco.movimientos FOR SELECT TO authenticated
  USING (kiosco_private.es_miembro_activo());
CREATE POLICY movimientos_insert_miembros
  ON kiosco.movimientos FOR INSERT TO authenticated
  WITH CHECK (
    kiosco_private.es_miembro_activo()
    AND creado_por = ((SELECT auth.jwt()) ->> 'sub')
  );
CREATE POLICY movimientos_delete_admin
  ON kiosco.movimientos FOR DELETE TO authenticated
  USING (kiosco_private.es_admin());

CREATE POLICY notas_select_miembros
  ON kiosco.notas FOR SELECT TO authenticated
  USING (kiosco_private.es_miembro_activo());
CREATE POLICY notas_insert_miembros
  ON kiosco.notas FOR INSERT TO authenticated
  WITH CHECK (
    kiosco_private.es_miembro_activo()
    AND creado_por = ((SELECT auth.jwt()) ->> 'sub')
  );
CREATE POLICY notas_update_miembros
  ON kiosco.notas FOR UPDATE TO authenticated
  USING (kiosco_private.es_miembro_activo())
  WITH CHECK (kiosco_private.es_miembro_activo());
CREATE POLICY notas_delete_miembros
  ON kiosco.notas FOR DELETE TO authenticated
  USING (kiosco_private.es_miembro_activo());

-- Browser access is column-limited: raw source documents stay available to
-- controlled migration tooling, never through the Kiosco Data API.
GRANT SELECT (id, nombre, email, rol, activo, fecha_creacion)
  ON kiosco.usuarios TO authenticated;

GRANT SELECT (id, fecha, monto, observacion, creado_por, fecha_creacion)
  ON kiosco.ganancias TO authenticated;
GRANT INSERT (id, fecha, monto, observacion, creado_por)
  ON kiosco.ganancias TO authenticated;
GRANT DELETE ON kiosco.ganancias TO authenticated;

GRANT SELECT (id, nombre, marca, detalle, precio, cantidad, codigo_barras,
  rubro, tiene_vencimiento, fecha_vencimiento, perecedero, creado_por, fecha_creacion)
  ON kiosco.productos TO authenticated;
GRANT INSERT (nombre, marca, detalle, precio, cantidad, codigo_barras, rubro,
  tiene_vencimiento, fecha_vencimiento, creado_por)
  ON kiosco.productos TO authenticated;
GRANT UPDATE (nombre, marca, detalle, precio, cantidad, codigo_barras, rubro,
  tiene_vencimiento, fecha_vencimiento, perecedero)
  ON kiosco.productos TO authenticated;
GRANT DELETE ON kiosco.productos TO authenticated;

GRANT SELECT (id, nombre, telefono, notas, creado_por, fecha_creacion)
  ON kiosco.clientes TO authenticated;
GRANT INSERT (nombre, telefono, notas, creado_por)
  ON kiosco.clientes TO authenticated;
GRANT UPDATE (nombre, telefono, notas)
  ON kiosco.clientes TO authenticated;
GRANT DELETE ON kiosco.clientes TO authenticated;

GRANT SELECT (id, cliente_id, tipo, monto, detalle, fecha, creado_por, fecha_creacion)
  ON kiosco.movimientos TO authenticated;
GRANT INSERT (cliente_id, tipo, monto, detalle, fecha, creado_por)
  ON kiosco.movimientos TO authenticated;
GRANT DELETE ON kiosco.movimientos TO authenticated;

GRANT SELECT (id, cliente_id, texto, hecho, creado_por, fecha_creacion)
  ON kiosco.notas TO authenticated;
GRANT INSERT (cliente_id, texto, hecho, creado_por)
  ON kiosco.notas TO authenticated;
GRANT UPDATE (hecho, texto)
  ON kiosco.notas TO authenticated;
GRANT DELETE ON kiosco.notas TO authenticated;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA kiosco TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA kiosco
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA kiosco
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
