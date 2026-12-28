// =============================================================
//  SESIÓN
// -------------------------------------------------------------
//  Abre la pantalla con la sesión guardada en el celular, sin
//  esperar al servidor, y valida el acceso por atrás. Los datos
//  están protegidos en la base (RLS): esto es solo comodidad.
// =============================================================

import { obtenerSesionLocal, getCurrentUser, logout } from "../services/auth.service.js";
import { obtenerPerfil } from "../services/usuarios.service.js";
import { olvidarDatos } from "./datos.js";

const CLAVE_PERFIL = "periquete:perfil";
const LOGIN = "../index.html";

const AVISO_SIN_VALIDAR =
  "No pudimos validar tu acceso. Volvé a ingresar; si continúa, avisá al administrador.";
const AVISO_SIN_PERFIL =
  "Tu usuario no tiene un perfil activo habilitado para este sistema.";

function perfilGuardado(uid) {
  try {
    const perfil = JSON.parse(localStorage.getItem(CLAVE_PERFIL));
    return perfil?.id === uid ? perfil : null;
  } catch {
    return null;
  }
}

function irAlLogin() {
  window.location.replace(LOGIN);
  return new Promise(() => {}); // la página se está yendo
}

export async function cerrarSesion(aviso) {
  localStorage.removeItem(CLAVE_PERFIL);
  olvidarDatos();
  if (aviso) sessionStorage.setItem("loginNotice", aviso);
  await logout().catch((error) => console.error("Al salir:", error));
  return irAlLogin();
}

async function validar(uid) {
  const actual = await getCurrentUser(); // lanza si no hay conexión
  if (!actual) return cerrarSesion(AVISO_SIN_VALIDAR);
  const perfil = await obtenerPerfil(uid);
  if (!perfil) return cerrarSesion(AVISO_SIN_PERFIL);
  localStorage.setItem(CLAVE_PERFIL, JSON.stringify(perfil));
  return perfil;
}

/** Devuelve { user, perfil }. Si no hay sesión, va al login. */
export async function abrirSesion() {
  const user = await obtenerSesionLocal();
  if (!user) return irAlLogin();

  const guardado = perfilGuardado(user.id);
  if (!guardado) return { user, perfil: await validar(user.id) };

  validar(user.id).catch((error) => console.warn("No se pudo revalidar el acceso:", error));
  return { user, perfil: guardado };
}
