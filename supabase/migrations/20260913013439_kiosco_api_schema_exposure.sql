-- Keep the project's current public APIs for Prode and Barberia, and expose
-- only Kiosco's dedicated schema in addition. kiosco_private stays private.
ALTER ROLE authenticator
  SET pgrst.db_schemas = 'public, graphql_public, kiosco';

NOTIFY pgrst, 'reload config';
