export const SUPABASE_PRODUCTION_PROJECT_REF = "uxdnedasfycjuopplrdh";

export function validarDestinoSupabase({ url, staging = false, refStaging }) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("SUPABASE_URL no es una URL válida.");
  }

  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("SUPABASE_URL debe usar HTTPS y no incluir credenciales.");
  }

  const suffix = ".supabase.co";
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname.endsWith(suffix)) {
    throw new Error("SUPABASE_URL debe ser el endpoint oficial del proyecto Supabase.");
  }
  const actualRef = hostname.slice(0, -suffix.length);

  if (!staging) {
    if (actualRef !== SUPABASE_PRODUCTION_PROJECT_REF) {
      throw new Error("El modo normal solo permite el proyecto Supabase de producción esperado.");
    }
    return actualRef;
  }

  if (!refStaging || refStaging === SUPABASE_PRODUCTION_PROJECT_REF) {
    throw new Error("--staging requiere SUPABASE_STAGING_PROJECT_REF de una rama que no sea producción.");
  }
  if (actualRef !== refStaging) {
    throw new Error("La URL no coincide exactamente con SUPABASE_STAGING_PROJECT_REF.");
  }

  return actualRef;
}
