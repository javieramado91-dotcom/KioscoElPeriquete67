// Perfil y rol de negocio de los usuarios habilitados para Kiosco.
// La autorización real se aplica también en RLS; el navegador solo consulta
// su propio perfil y no puede asignarse el rol de administrador.

import { supabase } from "../supabase/supabase-config.js";
import { resultadoSupabase } from "./supabase-result.js";

const COLUMNAS = "id,nombre,email,rol,activo";

export async function obtenerPerfil(uid) {
  const perfil = await resultadoSupabase(
    supabase
      .from("usuarios")
      .select(COLUMNAS)
      .eq("id", uid)
      .eq("activo", true)
      .maybeSingle(),
  );
  return perfil || null;
}

export function esAdmin(perfil) {
  return perfil?.rol === "admin";
}
