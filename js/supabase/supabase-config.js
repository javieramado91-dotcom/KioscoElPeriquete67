import { createClient } from "../vendor/supabase.js";

const CLAVE = "periquete:config";

async function pedirConfiguracion() {
  const response = await fetch("/api/config", { cache: "no-store" });
  const config = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(config.error || "No se pudo cargar la configuración de Supabase.");
  }
  if (!config.supabaseUrl || !config.publishableKey) {
    throw new Error("La configuración pública de Supabase está incompleta.");
  }
  localStorage.setItem(CLAVE, JSON.stringify(config));
  return config;
}

function configuracionGuardada() {
  try {
    const config = JSON.parse(localStorage.getItem(CLAVE));
    return config?.supabaseUrl && config?.publishableKey ? config : null;
  } catch {
    return null;
  }
}

// Son datos públicos y casi nunca cambian: usamos los guardados para no
// esperar, y los actualizamos por atrás. Si cambiaron, se recarga una vez.
const guardada = configuracionGuardada();
const { supabaseUrl, publishableKey } = guardada ?? (await pedirConfiguracion());
if (guardada) {
  pedirConfiguracion()
    .then((nueva) => {
      if (nueva.supabaseUrl !== supabaseUrl || nueva.publishableKey !== publishableKey) {
        window.location.reload();
      }
    })
    .catch(() => {}); // sin conexión: seguimos con la guardada
}

// Supabase administra tanto la sesión como los datos del Kiosco.
export const supabase = createClient(supabaseUrl, publishableKey, {
  db: { schema: "kiosco" },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
