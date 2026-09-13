-- Move Kiosco from Firebase Authentication to the existing Supabase Auth
-- account with the same email. This preserves every business row and rewrites
-- its author ID so new and historical data use one identity.

DO $$
DECLARE
  v_old_id text;
  v_auth_id text;
  v_profile_count integer;
BEGIN
  SELECT count(*), min(id)
  INTO v_profile_count, v_old_id
  FROM kiosco.usuarios
  WHERE lower(email) = lower('javieramado91@gmail.com');

  -- Development branches intentionally have no production data.
  IF v_profile_count = 0 THEN
    RETURN;
  END IF;
  IF v_profile_count <> 1 THEN
    RAISE EXCEPTION 'Se esperaba un único perfil de Kiosco para el correo de migración.';
  END IF;

  SELECT id::text
  INTO v_auth_id
  FROM auth.users
  WHERE lower(email) = lower('javieramado91@gmail.com')
    AND deleted_at IS NULL;

  IF v_auth_id IS NULL THEN
    -- Supabase preview branches do not copy Auth users. Keep their sample row
    -- untouched while still installing the schema functions below.
    IF EXISTS (SELECT 1 FROM auth.users) THEN
      RAISE EXCEPTION 'No existe una cuenta Supabase Auth activa para el perfil de Kiosco.';
    END IF;
    RAISE NOTICE 'Rama sin usuarios Auth: se omite únicamente el remapeo de identidad.';
  ELSE
    IF EXISTS (
      SELECT 1 FROM kiosco.usuarios WHERE id = v_auth_id AND id <> v_old_id
    ) THEN
      RAISE EXCEPTION 'El UID de Supabase ya pertenece a otro perfil de Kiosco.';
    END IF;

    UPDATE kiosco.ganancias SET creado_por = v_auth_id WHERE creado_por = v_old_id;
    UPDATE kiosco.productos SET creado_por = v_auth_id WHERE creado_por = v_old_id;
    UPDATE kiosco.clientes SET creado_por = v_auth_id WHERE creado_por = v_old_id;
    UPDATE kiosco.movimientos SET creado_por = v_auth_id WHERE creado_por = v_old_id;
    UPDATE kiosco.notas SET creado_por = v_auth_id WHERE creado_por = v_old_id;
    UPDATE kiosco.usuarios SET id = v_auth_id WHERE id = v_old_id;
  END IF;
END;
$$;

-- Only sessions issued by this Supabase project and listed as active Kiosco
-- members can read or write the custom schema. Other apps in the shared
-- project keep their own access model.
CREATE OR REPLACE FUNCTION kiosco_private.es_miembro_activo()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    ((SELECT auth.jwt()) ->> 'iss') = 'https://uxdnedasfycjuopplrdh.supabase.co/auth/v1'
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
    ((SELECT auth.jwt()) ->> 'iss') = 'https://uxdnedasfycjuopplrdh.supabase.co/auth/v1'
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

REVOKE ALL ON FUNCTION kiosco_private.es_miembro_activo() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION kiosco_private.es_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION kiosco_private.es_miembro_activo() TO authenticated;
GRANT EXECUTE ON FUNCTION kiosco_private.es_admin() TO authenticated;

NOTIFY pgrst, 'reload schema';
