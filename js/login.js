// =============================================================
//  CONTROLADOR DE LOGIN
// -------------------------------------------------------------
//  Maneja el formulario de inicio de sesión de index.html.
//  Si el usuario YA tiene sesión activa, lo manda directo al
//  inicio sin pedirle credenciales de nuevo.
// =============================================================

import {
  enviarRecuperacion,
  login,
  obtenerSesionLocal,
  traducirErrorAuth,
} from "./services/auth.service.js";

const form = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passInput = document.getElementById("password");
const errorBox = document.getElementById("loginError");
const successBox = document.getElementById("loginSuccess");
const btn = document.getElementById("btnLogin");
const resetBtn = document.getElementById("btnResetPassword");
let redireccionando = false;

function irAlInicio() {
  if (redireccionando) return;
  redireccionando = true;
  window.location.replace("pages/inicio.html");
}

const avisoAcceso = sessionStorage.getItem("loginNotice");
if (avisoAcceso) {
  errorBox.textContent = avisoAcceso;
  sessionStorage.removeItem("loginNotice");
}
const avisoExito = sessionStorage.getItem("loginSuccess");
if (avisoExito) {
  successBox.textContent = avisoExito;
  sessionStorage.removeItem("loginSuccess");
}

// Con una sesión guardada entra directo; el acceso se valida adentro.
if (await obtenerSesionLocal().catch(() => null)) irAlInicio();

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBox.textContent = "";
  successBox.textContent = "";
  btn.disabled = true;
  btn.textContent = "Ingresando...";

  try {
    await login(emailInput.value.trim(), passInput.value);
    irAlInicio();
  } catch (err) {
    errorBox.textContent = traducirErrorAuth(err);
    btn.disabled = false;
    btn.textContent = "Ingresar";
  }
});

resetBtn.addEventListener("click", async () => {
  const email = emailInput.value.trim();
  errorBox.textContent = "";
  successBox.textContent = "";
  if (!email || !emailInput.checkValidity()) {
    errorBox.textContent = "Escribí un correo electrónico válido para recuperar el acceso.";
    emailInput.focus();
    return;
  }

  resetBtn.disabled = true;
  resetBtn.textContent = "Enviando...";
  try {
    const redirectTo = new URL("pages/restablecer-clave.html", `${window.location.origin}/`).href;
    await enviarRecuperacion(email, redirectTo);
    successBox.textContent = "Te enviamos un enlace para crear una contraseña nueva. Revisá también Spam.";
  } catch (err) {
    errorBox.textContent = traducirErrorAuth(err);
  } finally {
    resetBtn.disabled = false;
    resetBtn.textContent = "Olvidé mi contraseña";
  }
});
