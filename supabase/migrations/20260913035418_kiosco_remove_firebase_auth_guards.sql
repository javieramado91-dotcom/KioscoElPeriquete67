-- Firebase Third-Party Auth is no longer configured. Remove the temporary
-- project-wide isolation layer that was required only for Firebase JWTs.

ALTER ROLE authenticator RESET pgrst.db_pre_request;

DO $$
DECLARE
  v_policy record;
BEGIN
  FOR v_policy IN
    SELECT schemaname, tablename
    FROM pg_policies
    WHERE policyname = 'kiosco_firebase_isolated'
  LOOP
    EXECUTE format(
      'DROP POLICY kiosco_firebase_isolated ON %I.%I',
      v_policy.schemaname,
      v_policy.tablename
    );
  END LOOP;
END;
$$;

DROP FUNCTION IF EXISTS kiosco_private.check_api_scope();
DROP FUNCTION IF EXISTS kiosco_private.es_token_firebase_kiosco();

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
