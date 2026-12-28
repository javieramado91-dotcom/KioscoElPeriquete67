// =============================================================
//  SERVICIO DE AUTENTICACIÓN
// -------------------------------------------------------------
//  Encapsula TODA la lógica de Supabase Authentication.
//  Las pantallas nunca llaman al proveedor directamente.
// =============================================================

import { supabase } from "../supabase/supabase-config.js";

/**
 * Inicia sesión con email y contraseña.
 */
export async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

/**
 * Cierra la sesión actual.
 */
export async function logout() {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw error;
}

/**
 * Observa el estado de autenticación.
 * Ejecuta `callback(user)` cada vez que el usuario entra o sale.
 * `user` es `null` cuando no hay sesión.
 */
export function observeAuth(callback) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    queueMicrotask(() => callback(session?.user ?? null));
  });
  return () => data.subscription.unsubscribe();
}

const sinConexion = (error) => error?.name === "AuthRetryableFetchError";

/**
 * Pregunta al servidor quién está autenticado. Devuelve null si la sesión no
 * vale. Si no hay conexión lanza el error: no es motivo para cerrar la sesión.
 */
export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (sinConexion(error)) throw error;
  if (error) return null;
  return data.user ?? null;
}

/**
 * Usuario de la sesión guardada en este equipo, sin esperar al servidor.
 */
export async function obtenerSesionLocal() {
  const { data, error } = await supabase.auth.getSession();
  if (sinConexion(error)) throw error;
  return data.session?.user ?? null;
}

/**
 * Devuelve el access token vigente para llamadas privadas.
 */
export async function obtenerTokenActual() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error("Tu sesión venció. Volvé a ingresar.");
  }
  return data.session.access_token;
}

/**
 * Envía el enlace oficial de Supabase para elegir una contraseña nueva.
 */
export async function enviarRecuperacion(email, redirectTo) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

export async function actualizarClave(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/** Traduce los códigos de Supabase Auth a mensajes en español. */
export function traducirErrorAuth(error) {
  const code = typeof error === "string" ? error : error?.code;
  const mensajes = {
    invalid_credentials: "Correo o contraseña incorrectos.",
    email_not_confirmed: "Primero tenés que confirmar tu correo electrónico.",
    over_request_rate_limit: "Demasiados intentos. Esperá unos minutos.",
    request_timeout: "La conexión demoró demasiado. Intentá nuevamente.",
    same_password: "La contraseña nueva debe ser diferente de la actual.",
    weak_password: "La contraseña debe tener al menos 6 caracteres.",
  };
  return mensajes[code] || "Ocurrió un error al iniciar sesión.";
}
