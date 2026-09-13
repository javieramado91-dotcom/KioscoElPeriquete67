-- Keep all existing Prode/Barberia clients working while preventing a Kiosco
-- Firebase identity from using the shared Data API outside schema kiosco.
-- This project-wide guard is intentionally isolated by Firebase issuer/aud.

CREATE OR REPLACE FUNCTION kiosco_private.check_api_scope()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_claims jsonb := COALESCE(
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
    '{}'::jsonb
  );
  v_headers jsonb := COALESCE(
    NULLIF(current_setting('request.headers', true), '')::jsonb,
    '{}'::jsonb
  );
  v_profile text;
BEGIN
  -- All non-Kiosco identities, including Prode/Barberia Supabase Auth users,
  -- pass through without changing their current request behavior.
  IF v_claims ->> 'iss' = 'https://securetoken.google.com/kioscoelperiquete67'
     AND v_claims ->> 'aud' = 'kioscoelperiquete67' THEN
    IF v_claims ->> 'role' IS DISTINCT FROM 'authenticated' THEN
      RAISE EXCEPTION 'Token de Kiosco con un rol de base de datos no permitido.'
        USING ERRCODE = '42501';
    END IF;

    IF v_claims ->> 'app' IS DISTINCT FROM 'kiosco' THEN
      RAISE EXCEPTION 'Token de Kiosco sin el claim de aplicación requerido.'
        USING ERRCODE = '42501';
    END IF;

    v_profile := lower(COALESCE(
      v_headers ->> 'accept-profile',
      v_headers ->> 'content-profile',
      'public'
    ));

    IF v_profile <> 'kiosco' THEN
      RAISE EXCEPTION 'La identidad de Kiosco solo puede usar el esquema kiosco.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION kiosco_private.check_api_scope() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kiosco_private.check_api_scope()
  TO anon, authenticated, service_role, authenticator;
GRANT USAGE ON SCHEMA kiosco_private
  TO anon, authenticated, service_role, authenticator;

-- The pre-request hook protects PostgREST RPCs and REST objects. The
-- restrictive policies below are defense in depth for GraphQL and any view
-- that invokes its base tables with security_invoker=true.
DO $$
DECLARE
  v_table record;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Hay tablas expuestas de public sin RLS; revisar antes de aislar Kiosco.';
  END IF;

  FOR v_table IN
    SELECT n.nspname, c.relname
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relrowsecurity
  LOOP
    EXECUTE format(
      'CREATE POLICY kiosco_firebase_isolated ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT kiosco_private.es_token_firebase_kiosco()) WITH CHECK (NOT kiosco_private.es_token_firebase_kiosco())',
      v_table.nspname,
      v_table.relname
    );
  END LOOP;
END;
$$;

-- Kiosco does not use Supabase Storage. Block its Firebase identity from the
-- existing Barberia bucket without changing Barberia's authenticated users.
CREATE POLICY kiosco_firebase_isolated
  ON storage.objects
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (NOT kiosco_private.es_token_firebase_kiosco())
  WITH CHECK (NOT kiosco_private.es_token_firebase_kiosco());

ALTER ROLE authenticator
  SET pgrst.db_pre_request = 'kiosco_private.check_api_scope';

NOTIFY pgrst, 'reload config';
