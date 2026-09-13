import { createClient } from "@supabase/supabase-js";

async function cargarConfiguracionPublica() {
  const response = await fetch("/api/config", { cache: "no-store" });
  const config = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(config.error || "No se pudo cargar la configuración de Supabase.");
  }
  if (!config.supabaseUrl || !config.publishableKey) {
    throw new Error("La configuración pública de Supabase está incompleta.");
  }
  return config;
}

const { supabaseUrl, publishableKey } = await cargarConfiguracionPublica();

// Supabase administra tanto la sesión como los datos del Kiosco.
export const supabase = createClient(supabaseUrl, publishableKey, {
  db: { schema: "kiosco" },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
