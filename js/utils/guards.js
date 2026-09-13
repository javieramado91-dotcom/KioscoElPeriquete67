// =============================================================
//  GUARDAS DE SESIÓN (PROTECCIÓN DE PÁGINAS)
// -------------------------------------------------------------
//  Centraliza la verificación "¿hay un usuario logueado?".
//  Toda página privada (inicio, ganancias, estadísticas) llama
//  a `protegerPagina()` al cargar. Si no hay sesión, redirige
//  al login. Si hay sesión, entrega el usuario + su perfil.
// =============================================================

import { getCurrentUser, logout } from "../services/auth.service.js";
import { obtenerPerfil } from "../services/usuarios.service.js";

/**
 * Protege una página privada.
 * @returns {Promise<{user: object, perfil: object}>}
 *          Se resuelve solo cuando hay sesión válida.
 *          Si no hay sesión, redirige a la pantalla de login.
 *
 * @param {string} rutaLogin Ruta relativa hacia el login.
 */
export async function protegerPagina(rutaLogin = "../index.html") {
  const user = await getCurrentUser();
  if (!user) {
    window.location.replace(rutaLogin);
    return new Promise(() => {});
  }

  let perfil;
  try {
    perfil = await obtenerPerfil(user.id);
  } catch (error) {
    console.error("No se pudo validar el acceso en Supabase.", error);
    sessionStorage.setItem(
      "loginNotice",
      "No pudimos validar tu acceso. Volvé a ingresar; si continúa, avisá al administrador.",
    );
    await logout();
    window.location.replace(rutaLogin);
    return new Promise(() => {});
  }
  if (!perfil) {
    sessionStorage.setItem(
      "loginNotice",
      "Tu usuario no tiene un perfil activo habilitado para este sistema.",
    );
    await logout();
    window.location.replace(rutaLogin);
    return new Promise(() => {});
  }
  return { user, perfil };
}
